import { describe, expect, it } from "vitest";
import { isSignInProblem, signInProblem, SIGN_IN_MESSAGES } from "./sign-in-errors";

describe("signInProblem", () => {
  it("tells a wrong password from the other causes", () => {
    expect(signInProblem({ code: "invalid_credentials", status: 400 })).toBe("invalid");
    expect(signInProblem({ code: "email_not_confirmed", status: 400 })).toBe("unconfirmed");
    expect(signInProblem({ code: "over_request_rate_limit", status: 429 })).toBe("tooMany");
    expect(signInProblem({ status: 429 })).toBe("tooMany");
    expect(signInProblem({ code: "user_banned", status: 400 })).toBe("inactive");
  });
  it("reads an outage as the service, not the person's password", () => {
    expect(signInProblem({ name: "AuthRetryableFetchError", status: 0 })).toBe("service");
    expect(signInProblem({ status: 503 })).toBe("service");
  });
  it("falls back to a wrong password for anything unknown", () => {
    expect(signInProblem({})).toBe("invalid");
  });
  it("only accepts known problems from the address bar", () => {
    expect(isSignInProblem("link")).toBe(true);
    expect(isSignInProblem("toString")).toBe(false);
    expect(isSignInProblem(undefined)).toBe(false);
    expect(Object.keys(SIGN_IN_MESSAGES)).toContain("inactive");
  });
});
