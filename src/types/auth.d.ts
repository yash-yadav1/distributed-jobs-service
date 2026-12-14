import "http";

declare module "http" {
    interface IncomingMessage {
        user?: {
            userId: number;
        };
    }
}