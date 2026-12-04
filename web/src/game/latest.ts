/**
 * Answers that may arrive out of order. A page that reads the same thing again and again (an angler's public room,
 * every twenty seconds and on every visit) can have two reads in the air at once, and the older one can come back
 * last. Each read takes a ticket when it starts; an answer is taken only if no later read has been taken before
 * it, so what is on screen never goes back in time.
 */
export interface Latest {
  /** A read starts: its ticket. */
  begin(): number;
  /** Would the answer of this read still be news? Changes nothing. */
  fresh(ticket: number): boolean;
  /** The answer of this read is put on screen: true if it may be, false if a later one already was. */
  accept(ticket: number): boolean;
}

export function latest(): Latest {
  let started = 0;
  let taken = 0;
  return {
    begin: () => ++started,
    fresh: (ticket) => ticket > taken,
    accept(ticket) {
      if (ticket <= taken) return false;
      taken = ticket;
      return true;
    },
  };
}
