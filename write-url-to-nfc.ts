#!/usr/bin/env node

import { Command } from "commander";
import type { Card, Reader } from "nfc-pcsc";
import * as ndef from "ndef";

type CliOptions = {
  url: string;
  timeoutMs: number;
};

function parseArgs(argv: string[]): CliOptions {
  const program = new Command()
    .name("write-url-to-nfc")
    .description("Write a URL to an NFC tag using a USB-attached reader.")
    .argument("<url>", "URL to write, e.g. https://example.com/song")
    .option(
      "-t, --timeout <seconds>",
      "seconds to wait for a tag before exiting",
      (value: string) => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0) {
          throw new Error("--timeout must be a non-negative number");
        }
        return parsed;
      },
      30
    )
    .showHelpAfterError();

  program.parse(argv, { from: "node" });

  const urlCandidate = program.args[0];
  if (typeof urlCandidate !== "string" || urlCandidate.length === 0) {
    throw new Error("URL is required");
  }

  const { timeout } = program.opts<{ timeout: number }>();

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlCandidate);
  } catch {
    throw new Error("URL must be valid and include protocol, e.g. https://example.com/song");
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("URL protocol must be http or https");
  }

  return { url: parsedUrl.toString(), timeoutMs: timeout * 1000 };
}

function buildNdefTlv(url: string): Buffer {
  const message = ndef.encodeMessage([ndef.uriRecord(url)]);
  if (message.length > 254) {
    throw new Error("URL is too large to encode in a short NDEF TLV record");
  }

  const tlv = Buffer.concat([Buffer.from([0x03, message.length]), Buffer.from(message), Buffer.from([0xfe])]);
  const paddedLength = Math.ceil(tlv.length / 4) * 4;
  return Buffer.concat([tlv, Buffer.alloc(paddedLength - tlv.length, 0x00)]);
}

function printNativeBindingHelp(): void {
  console.error(
    [
      "Could not load nfc-pcsc native bindings.",
      "Try reinstalling dependencies after switching Node versions.",
      "If build fails on macOS headers, install/update Xcode Command Line Tools and rebuild:",
      "  npm rebuild @pokusew/pcsclite --build-from-source",
    ].join("\n")
  );
}

async function loadNfc(): Promise<typeof import("nfc-pcsc")> {
  try {
    return await import("nfc-pcsc");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("Could not locate the bindings file")) {
      printNativeBindingHelp();
      process.exit(1);
    }
    throw error;
  }
}

async function writeUrlToTag(reader: Reader, url: string): Promise<void> {
  const payload = buildNdefTlv(url);
  let page = 4;

  for (let offset = 0; offset < payload.length; offset += 4) {
    const chunk = payload.subarray(offset, offset + 4);
    await reader.write(page, chunk, 4);
    page += 1;
  }
}

async function main(): Promise<void> {
  const { url, timeoutMs } = parseArgs(process.argv);
  const { NFC } = await loadNfc();
  const nfc = new NFC();
  const timer = setTimeout(() => {
    console.error("Timed out waiting for an NFC tag.");
    finish(1);
  }, timeoutMs);

  let finished = false;

  const finish = (code: number): void => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    nfc.close();
    process.exit(code);
  };

  nfc.on("reader", (reader: Reader) => {
    console.log(`Reader connected: ${reader.name}`);
    console.log(`Touch an NFC tag to write URL: ${url}`);

    reader.on("card", async (_card: Card) => {
      try {
        await writeUrlToTag(reader, url);
        console.log("Successfully wrote URL to NFC tag.");
        finish(0);
      } catch (error) {
        console.error(`Failed writing to tag: ${(error as Error).message}`);
        finish(1);
      }
    });

    reader.on("error", (error: Error) => {
      console.error(`Reader error (${reader.name}): ${error.message}`);
      finish(1);
    });

    reader.on("end", () => {
      console.error(`Reader disconnected: ${reader.name}`);
      finish(1);
    });
  });

  nfc.on("error", (error: Error) => {
    console.error(`NFC error: ${error.message}`);
    finish(1);
  });
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});