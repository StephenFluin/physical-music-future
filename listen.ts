import { Command } from "commander";
import type { Card, Reader } from "nfc-pcsc";

// NDEF specification for URI prefixes. 
// When an NFC tag stores a URL, it uses a 1-byte prefix code to save space.
const NDEF_URI_PREFIXES = [
  "", "http://www.", "https://www.", "http://", "https://", "tel:", "mailto:", 
  "ftp://anonymous:anonymous@", "ftp://ftp.", "ftps://", "sftp://", "smb://", 
  "nfs://", "ftp://", "dav://", "news:", "telnet://", "imap:", "rtsp://", "urn:", 
  "pop:", "sip:", "sips:", "tftp:", "btspp://", "btl2cap://", "btgoep://", 
  "tcpobex://", "irdaobex://", "file://", "urn:epc:id:", "urn:epc:tag:", 
  "urn:epc:pat:", "urn:epc:raw:", "urn:epc:", "urn:nfc:"
];

/**
 * Scans a raw byte buffer for NDEF URI records and extracts them as strings.
 */
function extractUrls(buffer: Buffer): string[] {
  const urls: string[] = [];
  
  for (let i = 2; i < buffer.length - 2; i++) {
    // Check for NDEF URI Record: Type 'U' (0x55) and Type Length (0x01)
    if (buffer[i] === 0x55 && buffer[i - 2] === 0x01) {
      const payloadLength = buffer[i - 1];
      
      // Ensure the payload actually fits in our read buffer to avoid out-of-bounds errors
      if (payloadLength > 1 && (i + 1 + payloadLength) <= buffer.length) {
        const prefixIndex = buffer[i + 1];
        
        if (prefixIndex >= 0 && prefixIndex < NDEF_URI_PREFIXES.length) {
          const prefix = NDEF_URI_PREFIXES[prefixIndex];
          // The URL data comes immediately after the 1-byte prefix code
          const urlData = buffer.subarray(i + 2, i + 1 + payloadLength);
          urls.push(prefix + urlData.toString("utf8"));
        }
      }
    }
  }
  return urls;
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

async function main(): Promise<void> {
  new Command()
    .name("listen")
    .description("Listen for NFC tags using a USB-attached reader.")
    .showHelpAfterError()
    .parse(process.argv);

  const { NFC } = await loadNfc();
  const nfc = new NFC();

  nfc.on("reader", (reader: Reader) => {
    console.log(`Reader ${reader.name} detected`);

    reader.on("card", async (card: Card) => {
      console.log(`Card detected: ${card.uid ?? "(no uid)"}`);
      
      try {
        let rawData = Buffer.alloc(0);
        
        // Read the first 40 pages (160 bytes) of user memory on the NTAG215.
        // Page 4 is where user memory (NDEF messages) begins. 
        // We use PC/SC pseudo-APDUs to read 4 pages (16 bytes) at a time.
        for (let page = 4; page < 44; page += 4) {
          // 0xFF 0xB0 0x00 <block> <length to read>
          const cmd = Buffer.from([0xFF, 0xB0, 0x00, page, 0x10]);
          const response = await reader.transmit(cmd, 40);
          
          // The response includes the data and a 2-byte status word (e.g., 90 00 for success)
          if (response.length >= 16) {
            rawData = Buffer.concat([rawData, response.subarray(0, 16)]);
          }
        }

        // Pass the raw memory buffer to our parser
        const urls = extractUrls(rawData);
        
        if (urls.length > 0) {
          console.log(`✅ Found HTTP Records:`);
          urls.forEach(url => console.log(` - ${url}`));
        } else {
          console.log(`❌ No HTTP Records found on this tag.`);
        }
        
      } catch (err) {
        console.error(`Error reading NDEF data from card: ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    reader.on("error", (err: Error) => {
      console.error(`Error on reader ${reader.name}: ${err.message}`);
    });

    reader.on("end", () => {
      console.log(`Reader ${reader.name} disconnected`);
    });
  });

  nfc.on("error", (err: Error) => {
    console.error(`NFC error: ${err.message}`);
  });
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});