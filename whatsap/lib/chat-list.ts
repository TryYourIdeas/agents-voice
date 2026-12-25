// Reads of the WhatsApp Web chat store. Not client.getChats()/getChatById(): see the notes in bot.ts and
// docs/learnings/whatsapp-web-js.md for why those fail.

export async function getChatNameById(client: any, chatId: string): Promise<string | undefined> {
    return client.pupPage!.evaluate((id: string) => {
        // @ts-ignore - whatsapp-web.js's injected webpack loader, untyped
        const chat = window.require('WAWebCollections').Chat.get(window.require('WAWebWidFactory').createWid(id));
        return chat ? (chat.formattedTitle || chat.name) : undefined;
    }, chatId);
}
