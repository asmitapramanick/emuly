/**
 * Counts the request and response bytes of one call: these bytes are Vercel Fast Origin Transfer.
 * The status, headers and bytes stay the same.
 *
 * Speed: the request size is its content-length header. A response with a content-length header, no
 * body, or a WebSocket upgrade is returned as it is. Only a streamed body passes through a counter,
 * which adds each chunk's length and forwards the same chunk, with no copy and no buffering.
 * `add` runs once, when the body ends or the client cancels it.
 */
export function meterBytes(request: Request, response: Response, add: (bytesIn: number, bytesOut: number) => void): Response {
  try {
    const bytesIn = Number(request.headers.get("content-length")) || 0;
    const length = response.headers.get("content-length");
    if (response.status === 101 || !response.body || length !== null) {
      add(bytesIn, Number(length) || 0);
      return response;
    }
    let bytesOut = 0, ended = false;
    const end = () => { if (!ended) { ended = true; add(bytesIn, bytesOut); } };
    const counted = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) { bytesOut += chunk.byteLength; controller.enqueue(chunk); },
      flush: end,
      cancel: end,
    } as Transformer<Uint8Array, Uint8Array>));
    return new Response(counted, { status: response.status, statusText: response.statusText, headers: response.headers });
  } catch { return response; }
}
