const BAUD_RATE = 115200;

/**
 * Thin Web Serial wrapper: opens a port, splits incoming text into lines,
 * and lets you send text back. Chromium browsers only.
 */
export default class SerialConnection {
    port: SerialPort | null = null;
    private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
    private encoder = new TextEncoder();

    static isSupported() {
        return "serial" in navigator;
    }

    // Must be called from a user gesture (click/keydown): it opens the port picker.
    async open(onLine: (line: string) => void, onClose: () => void) {
        this.port = await navigator.serial.requestPort();
        await this.port.open({ baudRate: BAUD_RATE });

        this.writer = this.port.writable!.getWriter();

        this.readLines(onLine).finally(() => {
            this.port = null;
            this.writer = null;
            onClose();
        });
    }

    send(text: string) {
        return this.writer?.write(this.encoder.encode(text));
    }

    private async readLines(onLine: (line: string) => void) {
        const port = this.port!;
        // Cast: w3c-web-serial's Uint8Array generic doesn't match the DOM lib's TextDecoderStream
        const reader = (port.readable as ReadableStream<BufferSource>)
            .pipeThrough(new TextDecoderStream())
            .getReader();
        let unfinishedLine = "";

        try {
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;

                const lines = (unfinishedLine + value).split("\n");
                unfinishedLine = lines.pop() ?? "";
                for (const line of lines) onLine(line.trim());
            }
        } catch (error) {
            // Thrown when the board is unplugged
            console.warn("Serial connection lost", error);
        } finally {
            reader.releaseLock();
        }
    }
}
