export type Debug = (event: string, fields?: Record<string, unknown>) => void;

export function logger(scope: Record<string, string>, write = console.log): Debug {
  const start = Date.now();
  return (event, fields) => {
    write(JSON.stringify({
      time: new Date().toISOString(), ...scope, event, elapsedMs: Date.now() - start, ...fields,
    }, (key, value) => {
      if (["review", "approval", "session", "token", "authorization"].includes(key.toLowerCase()))
        return "[redacted]";
      return typeof value === "string" ? value.replace(/\/review\/[\w-]+/g, "/review/[redacted]") : value;
    }));
  };
}

export function failure(error: unknown) {
  return error instanceof Error
    ? { error: error.message, stack: error.stack }
    : { error: String(error) };
}
