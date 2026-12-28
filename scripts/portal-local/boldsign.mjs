import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { escape, page } from "./google.mjs";

export const LOCAL_SIGN_SECRET = "local-sign-secret";

// Stands in for BoldSign: keeps the PDFs, and signing one tells the site like the real one does.
export function fakeBoldSign(file, { site, home, mail }) {
  const papers = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  const save = () => writeFileSync(file, JSON.stringify(papers));

  async function tell(paper) {
    const raw = JSON.stringify({
      event: { eventType: paper.status },
      data: {
        documentId: paper.id,
        status: paper.status,
        signerDetails: [{ declineMessage: paper.message ?? null }],
      },
    });
    const time = Math.floor(Date.now() / 1000);
    const sign = createHmac("sha256", LOCAL_SIGN_SECRET)
      .update(`${time}.${raw}`)
      .digest("hex");
    const reply = await fetch(`${site}/api/boldsign/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BoldSign-Event": paper.status,
        "X-BoldSign-Signature": `t=${time}, s0=${sign}`,
      },
      body: raw,
    });
    console.log(`boldsign  ${paper.title}  ${paper.status}  ${reply.status}`);
  }

  return async function handle({ method, path, query, body }) {
    const found = papers.find(
      (paper) => paper.id === (query.get("documentId") ?? query.get("id")),
    );
    if (method === "POST" && path === "/v1/document/send") {
      const [signer] = body.Signers;
      const paper = {
        id: randomUUID(),
        title: body.Title,
        name: signer.Name,
        email: signer.EmailAddress,
        status: "Sent",
        pdf: body.Files[0].base64.split(",")[1],
      };
      papers.push(paper);
      save();
      mail({
        from: "BoldSign <no-reply@boldsign.test>",
        to: [paper.email],
        subject: `Please sign ${paper.title}`,
        text: `${body.Message}\n\nOn the live site this is the real BoldSign email. Here, sign it on the pretend one:\n${home}\n`,
      });
      return { status: 201, json: { documentId: paper.id } };
    }
    if (path === "/v1/document/properties")
      return found
        ? {
            json: {
              documentId: found.id,
              status: found.status,
              signerDetails: [{ declineMessage: found.message ?? null }],
            },
          }
        : { status: 404, json: { error: "Not found" } };
    if (path === "/v1/document/download")
      return found
        ? { bytes: Buffer.from(found.pdf, "base64"), type: "application/pdf" }
        : { status: 404, json: { error: "Not found" } };
    if (method === "POST" && path === "/v1/document/revoke") {
      if (found) found.status = "Revoked";
      save();
      return found
        ? { status: 204 }
        : { status: 404, json: { error: "Not found" } };
    }
    if (path === "/answer" && found?.status === "Sent") {
      found.status = query.get("sign") ? "Completed" : "Declined";
      if (found.status === "Declined") found.message = "Not ready yet";
      save();
      await tell(found);
    }
    const rows = papers.toReversed().map((paper) => {
      const link = (more, words) =>
        `<a class="button" href="/boldsign/answer?id=${paper.id}${more}">${words}</a>`;
      return `<li><b>${escape(paper.title)}</b><br>${escape(paper.name)}, ${escape(paper.email)}<br><a href="/boldsign/v1/document/download?documentId=${paper.id}">PDF</a><p>${
        paper.status === "Sent"
          ? `${link("&sign=1", "Sign")} ${link("", "Decline")}`
          : escape(paper.status)
      }</p></li>`;
    });
    return {
      html: page(
        "Pretend BoldSign",
        `<p>On the live site the client signs on the real BoldSign page.</p><ul>${rows.join("") || "<li>Nothing to sign yet.</li>"}</ul>`,
      ),
    };
  };
}
