/** Microphone access (feature 069).
 *
 * The permission prompt is only shown while the browser still considers the click a user
 * gesture. Safari and Firefox lose that activation across an `await`, so `requestMicrophone`
 * MUST be called synchronously from the pointer/key handler, before the recorder module is
 * imported lazily. The constraints are `ideal`, not required: a browser without echo cancellation
 * must still return a stream instead of refusing with `OverconstrainedError`.
 */

export type MicrophoneProblem =
  | "unsupported"
  | "insecure"
  | "denied"
  | "not_found"
  | "busy"
  | "unknown";

export class MicrophoneUnavailable extends Error {
  readonly problem: MicrophoneProblem;

  constructor(problem: MicrophoneProblem) {
    super(problem);
    this.name = "MicrophoneUnavailable";
    this.problem = problem;
  }
}

const AUDIO: MediaStreamConstraints = {
  audio: {
    channelCount: { ideal: 1 },
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
  },
};

/** Call synchronously from the user gesture; it returns the pending permission prompt. */
export function requestMicrophone(): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    const insecure = typeof window !== "undefined" && window.isSecureContext === false;
    throw new MicrophoneUnavailable(insecure ? "insecure" : "unsupported");
  }
  try {
    return navigator.mediaDevices.getUserMedia(AUDIO);
  } catch {
    // Some old WebViews expose the method but throw when it is called.
    throw new MicrophoneUnavailable("unsupported");
  }
}

export function microphoneProblem(error: unknown): MicrophoneProblem {
  if (error instanceof MicrophoneUnavailable) return error.problem;
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
      case "SecurityError":
        return "denied";
      case "NotFoundError":
      case "DevicesNotFoundError":
        return "not_found";
      case "NotReadableError":
      case "TrackStartError":
        return "busy";
      case "OverconstrainedError":
      case "ConstraintNotSatisfiedError":
        return "unsupported";
      default:
        return "unknown";
    }
  }
  return "unknown";
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => track.stop());
}
