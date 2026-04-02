"use client";

import React, { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export const ConvertMarkdownToText = memo(function MarkdownBubble({
  text,
}: {
  text: string;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ node, ...props }) => (
          <a
            {...props}
            className="underline underline-offset-2 mr-1 text-blue-600"
            target="_blank"
            rel="noreferrer"
          />
        ),

        ul: ({ node, ...props }) => (
          <ul
            className="list-disc list-inside space-y-2 mb-5"
            {...props}
          />
        ),

        ol: ({ node, ...props }) => (
          <ol className="list-decimal list-inside space-y-2 mb-5" {...props} />
        ),

        li: ({ node, ...props }) => (
          <li style={{ marginBottom: "7px" }} {...props} />
        ),

        p: ({ node, ...props }) => (
          <p className="mb-5 leading-relaxed" {...props} />
        ),

        h1: ({ node, ...props }) => (
          <h1
            className="text-xl font-bold mt-3 mb-2"
            {...props}
          />
        ),

        h2: ({ node, ...props }) => (
          <h2
            className="text-lg font-semibold mt-3 mb-2"
            {...props}
          />
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
});
