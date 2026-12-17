
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";

const CONVERSATIONS = "conversations";
const MESSAGES = "messages";

export async function createConversation(userId: string) {
  const db = await getMongoDb();

  const conversation = {
    userId,
    title: "New conversation",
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

  const messages = await db
    .collection(MESSAGES)
    .find({
      conversationId: new ObjectId(conversationId),
      role: "assistant",
    })
    .sort({ createdAt: 1 })
    .toArray();

  return messages.flatMap((message) =>
    (message.retrievedSources || []).map((source: any) => ({
      ...source,
      messageId: message._id.toString(),
    }))
  );
}