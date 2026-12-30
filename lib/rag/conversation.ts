// import { Strong } from './../../node_modules/@types/mdast/index.d';

import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";

const CONVERSATIONS = "conversations";
const MESSAGES = "messages";

export async function createConversation(userId: string, conversationId : string, agentId : string) {
    const db = await getMongoDb();

    const conversation = {
        userId,
        title: "New conversation",
        conversationId: new ObjectId(conversationId),
        agentId ,
        createdAt: new Date(),
        updatedAt: new Date(),
    };

    const result = await db
        .collection(CONVERSATIONS)
        .insertOne(conversation);

    return {
        ...conversation,
        _id: result.insertedId,
    };
}

export async function saveMessage({
    conversationId,
    role,
    content,
    retrievedSources = [],
}: {
    conversationId: string;
    role: "user" | "assistant";
    content: string;
    retrievedSources?: any[];
}) {
    const db = await getMongoDb();

    const conversationObjectId = new ObjectId(conversationId);

    const message = {
        conversationId: conversationObjectId,
        role,
        content,
        retrievedSources,
        createdAt: new Date(),
    };

    const result = await db
        .collection(MESSAGES)
        .insertOne(message);

    await db.collection(CONVERSATIONS).updateOne(
        { _id: conversationObjectId },
        { $set: { updatedAt: new Date() } }
    );

    return {
        ...message,
        _id: result.insertedId,
    };
}

export async function getConversation({ conversationId }:
    { conversationId: string }) {
    const db = await getMongoDb();
    return await db.collection(CONVERSATIONS).findOne({
        conversationId: new ObjectId(conversationId)
    });
}

export async function getConversationHistory({
    conversationId,
    limit = 10,
}: {
    conversationId: string;
    limit?: number;
}) {
    const db = await getMongoDb();

    const messages = await db
        .collection(MESSAGES)
        .find({
            conversationId: new ObjectId(conversationId),
        })
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray();

    return messages.reverse();
}

export async function getConversationSources(
  conversationId: string
) {
  const db = await getMongoDb();

  const message = await db
    .collection(MESSAGES)
    .findOne(
      {
        conversationId: new ObjectId(conversationId),
        role: "assistant",
        retrievedSources: { $exists: true, $ne: [] },
      },
      {
        sort: { createdAt: -1 },
      }
    );

  return (message?.retrievedSources || []).map(
    (source: any) => ({
      ...source,
      messageId: message?._id.toString(),
    })
  );
}