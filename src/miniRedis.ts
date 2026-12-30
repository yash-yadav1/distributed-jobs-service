import net from "net";

const REDIS_PORT = Number(process.env.REDIS_PORT ?? 6379);

// turn ["INCR", "a"] into the RESP text  
function buildMessage(parts: string[]): string {
    let message = `*${parts.length}\r\n`;           
    for (const part of parts) {
        message += `$${Buffer.byteLength(part)}\r\n${part}\r\n`;  // length, then word
    }
    return message;
}

export function command(...parts: string[]): Promise<number> {
    return new Promise((resolve, reject) => {
        //  connect
        const socket = net.connect(REDIS_PORT, "127.0.0.1");
        let reply = "";
        socket.setTimeout(1000);   // don't wait forever

        //  send the command
        socket.on("connect", () => {
            socket.write(buildMessage(parts));
        });

        // read the reply, such as ":1\r\n"
        socket.on("data", (chunk) => {
            reply += chunk.toString();
            if (!reply.endsWith("\r\n")) {
                return;   // not complete yet
            }
            socket.end();

            if (reply.startsWith(":")) {
                resolve(Number(reply.slice(1)));   // a number
            } else {
                reject(new Error(reply));          // an error message
            }
        });

        // 4. things that can go wrong
        socket.on("timeout", () => {
            socket.destroy();
            reject(new Error("Mini Redis timed out"));
        });

        socket.on("error", (error) => {
            reject(error);
        });

        socket.on("close", () => {
            reject(new Error("Mini Redis closed the connection"));
        });
    });
}
