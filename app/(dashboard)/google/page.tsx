"use client";

import { useState } from "react";

type LogEntry = {
  type?: string;
  title?: string;
  step?: string;
  message?: string;
  data?: any;
};

export default function NewsStreamPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);

  const startProcess = () => {
    setLogs([]);
    setRunning(true);

    const es = new EventSource(
      "/api/news/google?category=all&page=1&limit=10"
    );

    es.onmessage = (event) => {
      const data: LogEntry = JSON.parse(event.data);

      setLogs((prev) => [...prev, data]);

      if (
        data.type === "completed" ||
        data.type === "error"
      ) {
        es.close();
        setRunning(false);
      }
    };

    es.onerror = () => {
      es.close();
      setRunning(false);

      setLogs((prev) => [
        ...prev,
        {
          type: "error",
          message: "Connection lost",
        },
      ]);
    };
  };

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-6 text-3xl font-bold">
          Google News Import Monitor
        </h1>

        <button
          onClick={startProcess}
          disabled={running}
          className="rounded bg-blue-600 px-6 py-3 text-white disabled:bg-gray-400"
        >
          {running
            ? "Processing..."
            : "Start News Import"}
        </button>

        <div className="mt-8 rounded-lg bg-white p-4 shadow">
          <h2 className="mb-4 text-xl font-semibold">
            Live Logs
          </h2>

          <div className="space-y-2">
            {logs.map((log, index) => (
              <div
                key={index}
                className="border-b py-2"
              >
                {log.title && (
                  <div className="font-semibold text-blue-600">
                    {log.title}
                  </div>
                )}

                {log.step && (
                  <div className="text-sm text-gray-500">
                    Step: {log.step}
                  </div>
                )}

                {log.message && (
                  <div className="text-gray-800">
                    {log.message}
                  </div>
                )}

                {log.type === "error" && (
                  <div className="text-red-600">
                    ❌ Error
                  </div>
                )}

                {log.type === "completed" && (
                  <div className="text-green-600">
                    ✅ Completed
                  </div>
                )}
              </div>
            ))}

            {!logs.length && (
              <div className="text-gray-400">
                No logs yet
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}