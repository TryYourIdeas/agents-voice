// Reads of the WhatsApp Web chat store. Not client.getChats()/getChatById(): see the notes in bot.ts and
// docs/learnings/whatsapp-web-js.md for why those fail.

export async function getChatNameById(client: any, chatId: string): Promise<string | undefined> {
    return client.pupPage!.evaluate((id: string) => {
        // @ts-ignore - whatsapp-web.js's injected webpack loader, untyped
        const chat = window.require('WAWebCollections').Chat.get(window.require('WAWebWidFactory').createWid(id));
        return chat ? (chat.formattedTitle || chat.name) : undefined;
    }, chatId);
}

export interface Recipient { id: string; name: string; isGroup: boolean }

/** The chats of the account that a message can go to: groups and users. */
export async function listRecipients(client: any): Promise<Recipient[]> {
    const chats: Recipient[] = await client.pupPage!.evaluate(() => {
        // @ts-ignore - whatsapp-web.js's injected webpack loader, untyped
        return window.require('WAWebCollections').Chat.getModelsArray().map((chat: any) => {
            const id = chat.id?._serialized ?? '';
            return { id, name: chat.formattedTitle || chat.name || chat.id?.user || id, isGroup: id.endsWith('@g.us') };
        });
    });
    return chats.filter((c) => /@(c\.us|g\.us|lid)$/.test(c.id)).sort((a, b) => a.name.localeCompare(b.name));
}
