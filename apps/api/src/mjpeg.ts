/** Единый MJPEG-стрим: один формат, backpressure, корректное закрытие. */
export function mjpegResponse(
  getFrame: () => { jpeg: Buffer | null; seq: number },
  fps: number,
  signal: AbortSignal,
): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let lastSeq = -1;
      let closed = false;
      const tick = (): void => {
        if (closed) return;
        if (controller.desiredSize !== null && controller.desiredSize <= 0) return;
        const { jpeg, seq } = getFrame();
        if (!jpeg || seq === lastSeq) return;
        lastSeq = seq;
        controller.enqueue(
          Buffer.concat([
            Buffer.from("--frame\r\nContent-Type: image/jpeg\r\n\r\n"),
            jpeg,
            Buffer.from("\r\n"),
          ]),
        );
      };
      const timer = setInterval(tick, Math.max(1000 / Math.max(1, fps), 10));
      const close = (): void => {
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* уже закрыт */
        }
      };
      signal.addEventListener("abort", close);
    },
  });
  return new Response(body as unknown as BodyInit, {
    headers: {
      "Content-Type": "multipart/x-mixed-replace; boundary=frame",
      "Cache-Control": "no-store",
    },
  });
}
