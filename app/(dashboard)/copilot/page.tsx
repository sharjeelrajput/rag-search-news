
"use client";

import { useState, FormEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

type Source = {
  citationId: number;
  title: string;
  source: string;
  publishedAt?: string;
  url: string;
};

type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
};

const suggestions = [
  "What are the latest AI developments?",
  "What is happening in global politics?",
  "Summarize recent technology news.",
  "What are the latest economic developments?",
];

const markdownComponents: Components = {
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-400 underline underline-offset-2 hover:text-blue-300"
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-2 border-gray-600 pl-4 text-gray-400">
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <code className="rounded bg-gray-800 px-1.5 py-0.5 font-mono text-sm text-blue-200">
      {children}
    </code>
  ),
  h1: ({ children }) => (
    <h1 className="mb-3 mt-6 text-2xl font-semibold text-white">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-3 mt-5 text-xl font-semibold text-white">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-2 mt-4 text-lg font-semibold text-white">{children}</h3>
  ),
  li: ({ children }) => <li className="my-1 pl-1">{children}</li>,
  ol: ({ children }) => (
    <ol className="my-3 list-decimal space-y-1 pl-6">{children}</ol>
  ),
  p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
  pre: ({ children }) => (
    <pre className="my-4 overflow-x-auto rounded-lg bg-gray-900 p-4 text-sm">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        {children}
      </table>
    </div>
  ),
  td: ({ children }) => (
    <td className="border border-gray-700 px-3 py-2">{children}</td>
  ),
  th: ({ children }) => (
    <th className="border border-gray-700 bg-gray-900 px-3 py-2 font-semibold">
      {children}
    </th>
  ),
  ul: ({ children }) => (
    <ul className="my-3 list-disc space-y-1 pl-6">{children}</ul>
  ),
};

export default function CopilotPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendMessage(
    event?: FormEvent<HTMLFormElement>,
    question?: string
  ) {
    event?.preventDefault();

    const query = (question || input).trim();

    if (!query || loading) return;

    setInput("");

    setMessages((previous) => [
      ...previous,
      {
        role: "user",
        content: query,
      },
    ]);

    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Something went wrong.");
      }

      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: data.answer,
          sources: data.sources || [],
        },
      ]);
    } catch (error) {
      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content:
            error instanceof Error
              ? error.message
              : "Unable to get a response.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
            <span className="text-xl">✦</span>
          </div>

          <div>
            <h1 className="font-semibold">News Copilot</h1>
            <p className="text-xs text-gray-400">
              AI-powered news research assistant
            </p>
          </div>

          <div className="ml-auto rounded-full border border-green-800 px-3 py-1 text-xs text-green-400">
            News RAG
          </div>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-8">
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600/20 text-3xl">
              ✦
            </div>

            <h2 className="mb-2 text-3xl font-semibold">
              Explore your news feed
            </h2>

            <p className="mb-8 max-w-lg text-center text-gray-400">
              Ask questions about your collected news articles.
              I'll search your news database and provide answers
              with original sources.
            </p>

            <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => sendMessage(undefined, suggestion)}
                  className="rounded-xl border border-gray-800 p-4 text-left text-sm text-gray-300 transition hover:border-blue-500 hover:bg-gray-900"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-8 pb-8">
            {messages.map((message, index) => (
              <div
                key={index}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-2xl"
                    : "max-w-3xl"
                }
              >
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {message.role === "user" ? "You" : "News Copilot"}
                </div>

                <div
                  className={
                    message.role === "user"
                      ? "whitespace-pre-wrap rounded-2xl bg-blue-600 px-5 py-3"
                      : "leading-7 text-gray-200"
                  }
                >
                  {message.role === "user" ? (
                    message.content
                  ) : (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={markdownComponents}
                    >
                      {message.content}
                    </ReactMarkdown>
                  )}
                </div>

                {message.sources && message.sources.length > 0 && (
                  <div className="mt-5">
                    <h3 className="mb-3 text-sm font-semibold text-gray-300">
                      Sources ({message.sources.length})
                    </h3>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {message.sources.map((source) => (
                        <a
                          key={source.citationId}
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl border border-gray-800 bg-gray-900 p-4 transition hover:border-blue-500"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span className="rounded bg-blue-500/15 px-2 py-1 text-xs text-blue-400">
                              [{source.citationId}] {source.source}
                            </span>

                            <span className="text-xs text-gray-500">
                              {source.publishedAt
                                ? new Date(
                                    source.publishedAt
                                  ).toLocaleDateString()
                                : ""}
                            </span>
                          </div>

                          <p className="text-sm font-medium text-gray-200">
                            {source.title}
                          </p>

                          <p className="mt-3 text-xs text-blue-400">
                            Read original article ↗
                          </p>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="text-sm text-gray-400">
                Searching news and generating your answer...
              </div>
            )}
          </div>
        )}

        <form
          onSubmit={sendMessage}
          className="sticky bottom-0 mt-6 rounded-2xl border border-gray-700 bg-gray-900 p-3"
        >
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey
              ) {
                event.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask anything about your news feed..."
            rows={2}
            className="w-full resize-none bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-gray-500"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500">
              Answers are based on retrieved news articles.
            </span>

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Searching..." : "Ask Copilot"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}