type Session = { userId: number; id: string };

/**
 * The video is for the signed-in browser, so one session read gives both the user and the session.
 * readSession already refuses a blocked user or an expired session.
 */
export function streamSessionUser(getSession: () => Promise<Session | null | undefined>) {
  return async () => {
    const session = await getSession();
    return session ? { id: session.userId, sessionId: session.id } : null;
  };
}
