import { useEffect, useRef } from 'react';
import { PianoKeyboardRenderer } from '../../notation/pianoKeyboardRenderer';

interface PianoDeckProps {
  onRendererReady: (renderer: PianoKeyboardRenderer | null) => void;
  onAuditionKey: (midi: number) => void;
}

export function PianoDeck({ onRendererReady, onAuditionKey }: PianoDeckProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PianoKeyboardRenderer | null>(null);
  const isPointerDownRef = useRef(false);
  const lastAuditionedMidiRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const renderer = new PianoKeyboardRenderer(canvas);
    rendererRef.current = renderer;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      renderer.resize(rect.width, rect.height);
    };
    handleResize();
    onRendererReady(renderer);

    const observer = new ResizeObserver(handleResize);
    observer.observe(container);

    return () => {
      observer.disconnect();
      rendererRef.current = null;
      onRendererReady(null);
    };
  }, [onRendererReady]);

  const hitTestEvent = (e: React.PointerEvent<HTMLCanvasElement>): number | null => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return null;
    const rect = canvas.getBoundingClientRect();
    return renderer.hitTest(e.clientX - rect.left, e.clientY - rect.top);
  };

  return (
    <section className="piano-deck" ref={containerRef} aria-label="88 键音乐会钢琴键盘">
      <canvas
        ref={canvasRef}
        className="piano-canvas"
        onPointerDown={(e) => {
          isPointerDownRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const midi = hitTestEvent(e);
          if (midi !== null) {
            lastAuditionedMidiRef.current = midi;
            onAuditionKey(midi);
          }
        }}
        onPointerMove={(e) => {
          const midi = hitTestEvent(e);
          rendererRef.current?.setHoveredMidi(midi);
          if (isPointerDownRef.current && midi !== null && midi !== lastAuditionedMidiRef.current) {
            lastAuditionedMidiRef.current = midi;
            onAuditionKey(midi);
          }
        }}
        onPointerUp={() => {
          isPointerDownRef.current = false;
          lastAuditionedMidiRef.current = null;
        }}
        onPointerLeave={() => {
          isPointerDownRef.current = false;
          lastAuditionedMidiRef.current = null;
          rendererRef.current?.setHoveredMidi(null);
        }}
      />
    </section>
  );
}
