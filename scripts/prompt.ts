/** Questions asked in the terminal by the server commands. */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

/** Terminal output that can be silenced while a password is typed. */
export function createPrompt() {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const readline = createInterface({ input: process.stdin, output, terminal: true });

  return {
    async ask(question: string, options: { hidden?: boolean } = {}): Promise<string> {
      // The question goes through readline: in terminal mode it redraws the
      // line when it asks, which would erase text written to stdout beforehand.
      // The prompt is written synchronously, so muting afterwards hides only
      // what is typed.
      const answer = readline.question(question);
      muted = options.hidden === true;
      try {
        return await answer;
      } finally {
        if (muted) process.stdout.write("\n");
        muted = false;
      }
    },
    close: () => readline.close(),
  };
}
