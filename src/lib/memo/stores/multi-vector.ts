import { MultiVectorRetriever } from "@langchain/classic/retrievers/multi_vector";
import { ContextualCompressionRetriever } from "@langchain/classic/retrievers/contextual_compression";
import { DocumentCompressorPipeline } from "@langchain/classic/retrievers/document_compressors";
import { EmbeddingsFilter } from "@langchain/classic/retrievers/document_compressors/embeddings_filter";
import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import type { BaseRetrieverInterface } from "@langchain/core/retrievers";
import { InMemoryStore, type BaseStore } from "@langchain/core/stores";
import type { VectorStoreInterface } from "@langchain/core/vectorstores";

export type CreateMultiVectorRetrieverOptions = {
  vectorstore: VectorStoreInterface;
  byteStore?: BaseStore<string, Uint8Array>;
  idKey?: string;
  childK?: number;
  parentK?: number;
  enableCompression?: boolean;
  embeddings?: EmbeddingsInterface;
  similarityThreshold?: number;
  compressionK?: number;
};

/**
 * Builds a MultiVector retriever and optionally wraps it in contextual compression.
 */
export function createMultiVectorRetriever(
  options: CreateMultiVectorRetrieverOptions
): BaseRetrieverInterface {
  const {
    vectorstore,
    byteStore = new InMemoryStore<Uint8Array>(),
    idKey = "doc_id",
    childK = 20,
    parentK = 5,
    enableCompression = false,
    embeddings,
    similarityThreshold = 0.75,
    compressionK = 8,
  } = options;

  const baseRetriever = new MultiVectorRetriever({
    vectorstore,
    byteStore,
    idKey,
    childK,
    parentK,
  });

  if (!enableCompression) {
    return baseRetriever;
  }

  if (!embeddings) {
    throw new Error("embeddings is required when enableCompression=true");
  }

  const compressor = new DocumentCompressorPipeline({
    transformers: [
      new EmbeddingsFilter({
        embeddings,
        similarityThreshold,
        k: compressionK,
      }),
    ],
  });

  return new ContextualCompressionRetriever({
    baseRetriever,
    baseCompressor: compressor,
  });
}
