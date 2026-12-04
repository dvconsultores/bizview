import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MicrophoneUnavailable,
  microphoneProblem,
  requestMicrophone,
  stopStream,
} from "../../src/voice/microphone";

function setMediaDevices(value: unknown): void {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value });
}

afterEach(() => {
  setMediaDevices(undefined);
  vi.restoreAllMocks();
});

describe("microphone permission request", () => {
  it("calls getUserMedia immediately, before any await can lose the user gesture", () => {
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => undefined));
    setMediaDevices({ getUserMedia });

    void requestMicrophone();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("asks for mono audio with ideal processing constraints", async () => {
    const track = { stop: vi.fn() };
    const stream = { getTracks: () => [track] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    setMediaDevices({ getUserMedia });

    await expect(requestMicrophone()).resolves.toBe(stream);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        channelCount: { ideal: 1 },
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
      },
    });

    stopStream(stream);
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("reports a browser without getUserMedia as unsupported", () => {
    setMediaDevices(undefined);
    try {
      requestMicrophone();
      throw new Error("requestMicrophone should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(MicrophoneUnavailable);
      expect((error as MicrophoneUnavailable).problem).toBe("unsupported");
    }
  });

  it("maps the permission failures every browser reports", () => {
    expect(microphoneProblem(new DOMException("", "NotAllowedError"))).toBe("denied");
    expect(microphoneProblem(new DOMException("", "SecurityError"))).toBe("denied");
    expect(microphoneProblem(new DOMException("", "NotFoundError"))).toBe("not_found");
    expect(microphoneProblem(new DOMException("", "NotReadableError"))).toBe("busy");
    expect(microphoneProblem(new DOMException("", "OverconstrainedError"))).toBe("unsupported");
    expect(microphoneProblem(new MicrophoneUnavailable("insecure"))).toBe("insecure");
    expect(microphoneProblem(new Error("unexpected"))).toBe("unknown");
  });
});
