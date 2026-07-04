declare module "nfc-pcsc" {
  import { EventEmitter } from "node:events";

  export type Card = {
    atr?: Buffer;
    standard?: string;
    type?: string;
    uid?: string;
  };

  export class Reader extends EventEmitter {
    name: string;
    autoProcessing: boolean;

    on(event: "card", listener: (card: Card) => void | Promise<void>): this;
    on(event: "error", listener: (error: Error) => void): this;
    on(event: "end", listener: () => void): this;

    write(blockNumber: number, data: Buffer, blockSize?: number): Promise<true | true[]>;
  }

  export class NFC extends EventEmitter {
    constructor(logger?: unknown);
    on(event: "reader", listener: (reader: Reader) => void): this;
    on(event: "error", listener: (error: Error) => void): this;
    close(): void;
  }
}

declare module "ndef" {
  export type NdefRecord = {
    tnf: number;
    type: string;
    id: number[];
    payload: number[];
    value?: string;
  };

  export function uriRecord(uri: string, id?: number[]): NdefRecord;
  export function encodeMessage(records: NdefRecord[]): number[];
}
