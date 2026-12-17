"use client";

import { useState } from "react";

type LogEntry = {
  type?: string;
  date?: string;
  title?: string;
  step?: string;
  message?: string;
  data?: unknown;
};

const getToday = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export default function NewsStreamPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");
  const [dateError, setDateError] = useState("");

  const startProcess = () => {
    if (!selectedDate) return;

    const today = getToday();
    if (selectedDate >= today) {
      setDateError("Choose a date before today.");
      return;
    }

    setDateError("");

    setLogs([]);
    setRunning(true);

    const params = new URLSearchParams({
      category: "all",
      page: "1",
      limit: "10",
      after: selectedDate,
      before: today,
    });

    const es = new EventSource(`/api/news/google?${params.toString()}`);

    es.onmessage = (event) => {
      const data: LogEntry = JSON.parse(event.data);

      setLogs((prev) => [...prev, { ...data, date: selectedDate }]);

      if (data.type === "completed" || data.type === "error") {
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
          date: selectedDate,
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

        <label className="mb-4 flex w-fit flex-col gap-1 font-medium">
          After date
          <input
            type="date"
            value={selectedDate}
            onChange={(event) => {
              setSelectedDate(event.target.value);
              setDateError("");
            }}
            disabled={running}
            className="rounded border border-gray-300 bg-white px-3 py-2"
          />
        </label>

        <p className="mb-4 text-sm text-gray-600">
          Select a YYYY-MM-DD date. News is fetched from that date up to today
          (today is the exclusive end date).
        </p>

        {dateError && (
          <p className="mb-4 text-sm text-red-600">{dateError}</p>
        )}

        <button
          onClick={startProcess}
          disabled={running || !selectedDate}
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
                {log.date && (
                  <div className="text-sm font-medium text-gray-500">
                    Date range starts: {log.date}
                  </div>
                )}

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