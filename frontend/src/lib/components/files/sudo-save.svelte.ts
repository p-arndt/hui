// Saving a file the login may not write, as root through sudo. The question stays open until the
// save worked or the user gave up, so a wrong password can be corrected and the edit is never lost.
import { SessionService } from "$bindings/hui/services";
import { errMsg } from "$lib/utils";

/** Whether a failed WriteText was refused for lack of permission (a Go test pins the wording). */
export function isDenied(e: unknown): boolean {
  return /permission denied$/i.test(errMsg(e));
}

/** The user closed the question without saving. */
export class SudoCancelled extends Error {}

interface Question {
  text: string;
  resolve: () => void;
  reject: (e: Error) => void;
}

export class SudoSave {
  private question: Question | null = null;
  open = $state(false);
  /** The file in question; it stays set while the dialog fades out. */
  path = $state("");
  /** sudo wants a password. */
  needsPassword = $state(false);
  busy = $state(false);
  error = $state<string | null>(null);

  constructor(private readonly alias: string) {}

  /** Offers to save text with sudo. Resolves once it is on the server, rejects with SudoCancelled. */
  ask(path: string, text: string): Promise<void> {
    this.path = path;
    this.needsPassword = false;
    this.error = null;
    this.open = true;
    return new Promise((resolve, reject) => (this.question = { text, resolve, reject }));
  }

  /** Saves. The password is passed on and not kept. */
  async submit(password: string): Promise<void> {
    const q = this.question;
    if (!q || this.busy) return;
    this.busy = true;
    this.error = null;
    try {
      const { kind } = await SessionService.WriteTextSudo(this.alias, this.path, q.text, password);
      if (kind === "ok") {
        this.close();
        q.resolve();
        return;
      }
      this.needsPassword = true;
      if (kind === "wrong") this.error = "Wrong password. Try again, your edit is still here.";
    } catch (e) {
      this.error = errMsg(e).replace(`save ${this.path}: `, ""); // the dialog names the file already
    } finally {
      this.busy = false;
    }
  }

  /** Gives up; not while a save is on its way, since that could still go through. */
  cancel(): void {
    if (this.busy) return;
    this.question?.reject(new SudoCancelled("not saved"));
    this.close();
  }

  private close(): void {
    this.question = null;
    this.open = false;
  }
}
