import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  extractMessageIds,
  hashMessageId,
  parseEmailAddress,
  renderEmail,
  threadAddress,
  threadIdFor,
} from "../extension/lib/email-thread";

const hash = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 16);

describe("email threads without a state store", () => {
  it("keeps the Resend adapter's thread id format, so saved thread ids still match", () => {
    expect(hashMessageId("<a@mail.com>")).toBe(hash("<a@mail.com>"));
    expect(threadIdFor({ from: "Ann <Ann@Example.com>", messageId: "<first@mail.com>", headers: {} })).toBe(
      `resend:ann@example.com:${hash("<first@mail.com>")}`,
    );
  });

  it("puts a reply in the thread of the conversation's first email (References root)", () => {
    const first = threadIdFor({ from: "ann@example.com", messageId: "<first@mail.com>" });
    const reply = threadIdFor({
      from: "ann@example.com",
      messageId: "<third@mail.com>",
      headers: { references: "<first@mail.com> <second@leads.example>", "In-Reply-To": "<second@leads.example>" },
    });
    expect(reply).toBe(first);
  });

  it("reads Resend's JSON-array References and falls back to In-Reply-To", () => {
    expect(extractMessageIds("<b>", '["<a>","<b>"]')).toEqual(["<a>", "<b>"]);
    expect(extractMessageIds("<b>", undefined)).toEqual(["<b>"]);
    expect(threadIdFor({ from: "a@b.c", messageId: "<x>", headers: { "in-reply-to": "<root>" } })).toBe(`resend:a@b.c:${hash("<root>")}`);
  });

  it("parses addresses and thread ids", () => {
    expect(parseEmailAddress("Bob <BOB@X.IO>")).toBe("bob@x.io");
    expect(threadAddress("resend:bob@x.io:0123456789abcdef")).toBe("bob@x.io");
    expect(() => threadAddress("nope")).toThrow();
  });

  it("renders the agent's Markdown as an email body", () => {
    const { html, text } = renderEmail("Hello **there**\n\n- one\n- two");
    expect(html).toContain("<strong>there</strong>");
    expect(html).toContain("<li>one</li>");
    expect(text).toContain("Hello **there**");
  });
});
