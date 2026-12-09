import { describe, expect, it } from "vitest";

import { FrameParser } from "../frame_parser.js";

const frame = (text: string): Buffer => {
  const payload = Buffer.from(text);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(payload.length, 0);
  return Buffer.concat([header, payload]);
};

describe("FrameParser", () => {
  it("полный кадр", () => {
    const parser = new FrameParser();
    expect(parser.push(frame("one")).map(String)).toEqual(["one"]);
  });

  it("кадр из двух chunk", () => {
    const parser = new FrameParser();
    const data = frame("hello");
    expect(parser.push(data.subarray(0, 3))).toEqual([]);
    expect(parser.push(data.subarray(3)).map(String)).toEqual(["hello"]);
  });

  it("кадр из многих chunk", () => {
    const parser = new FrameParser();
    const data = frame("abcdefgh");
    const out: Buffer[] = [];
    for (const byte of data) out.push(...parser.push(Buffer.from([byte])));
    expect(out.map(String)).toEqual(["abcdefgh"]);
  });

  it("несколько кадров в одном chunk", () => {
    const parser = new FrameParser();
    const out = parser.push(Buffer.concat([frame("a"), frame("b"), frame("c")]));
    expect(out.map(String)).toEqual(["a", "b", "c"]);
  });

  it("повреждённый заголовок восстанавливает синхронизацию", () => {
    const parser = new FrameParser();
    const out = parser.push(Buffer.concat([Buffer.from([0xde, 0xad, 0xbe, 0xef]), frame("ok")]));
    expect(out.map(String)).toEqual(["ok"]);
  });

  it("слишком большой кадр отбрасывается", () => {
    const parser = new FrameParser(8);
    const big = Buffer.alloc(4);
    big.writeUInt32BE(100, 0);
    const out = parser.push(Buffer.concat([big, frame("ok")]));
    expect(out.map(String)).toEqual(["ok"]);
  });

  it("неожиданное завершение потока не теряется молча", () => {
    const parser = new FrameParser();
    const data = frame("partial");
    parser.push(data.subarray(0, 5));
    expect(parser.flush().length).toBe(5);
  });

  it("случайные бинарные данные не роняют парсер", () => {
    const parser = new FrameParser();
    const random = Buffer.from(Array.from({ length: 1024 }, (_, i) => (i * 37) % 256));
    expect(() => parser.push(random)).not.toThrow();
    parser.flush();
    expect(parser.push(frame("after")).map(String)).toEqual(["after"]);
  });
});
