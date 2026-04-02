import { BM25Retriever } from "@langchain/community/retrievers/bm25";
import { MemoryManager } from "./MemoryManager";
import { bn25Retriever, formatDocumentsAsString } from "./stores/BM25";
import { docEmbeddingMultiVector } from "./stores/multi-vector";
import { compressTMTool } from "./tools/STMCompressTools";
import { Document } from "@langchain/core/documents";
import { readFile } from "fs";
import { UserData } from "./MemoryManager";
//import { BM25Retriever } from "@langchain/community/retrievers/bm25";
function estimateTokens(text: string) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return Math.ceil(words * 1.3);
}
export class ContextAssembler {
  private memory: MemoryManager;
  private modelContextLimit: number;
  private userData:UserData
  constructor(memoryManager: MemoryManager, modelContextLimit: number,userData:UserData) {
  this.memory = memoryManager;
  this.modelContextLimit = modelContextLimit;
   this.userData=userData
}
async assemble(userQuery: string, options = {}) {
  const systemPrompt = await this.memory.readMemoryFiles("system_prompt-${this.userData.userId}.md");
  const userProfile=await this.memory.readMemoryFiles("MEMORY-${this.userData.userId}.md");
  const todayLog=await this.memory.readToday(new Date());
  let relevantLongTermMemory=''
  const archiveLog=await this.memory.readArchiveFile()
  //let relevantLongTermMemory = null;
   const vectorData=await queryMultiVector({userId:this.userData.userId,query:userQuery})
   const docToString=formatDocumentsAsString(vectorData?.retrievedDocs)
   relevantLongTermMemory+=`\n\n<data_retrieved_from_vector_db>\n${docToString}\n\n</data_retrieved_from_vector_db>`
   if(archiveLog.exist){
    const bm25Data=await bn25Retriever(archiveLog?.data as string,userQuery)
    relevantLongTermMemory+=`\n\n#<data_retrieved_from_daily_log_archive>  ${bm25Data}</data_retrieved_from_daily_log_archive`
   }
   //console.log('relevantLongTermMemory :::', relevantLongTermMemory)
const fixedLayers =[ `
# System Layer\n${systemPrompt}
# Profile Layer\n${userProfile}
# Relevant LTM Layer\n${relevantLongTermMemory || "No relevant long-term memory"}
# Recent STM Layer\n${todayLog}
`];
const fixedText = fixedLayers.join("\n\n");

const finalPrompt = `${fixedText}\n\n# New Input\n${userQuery}`;
const numberofTokens=estimateTokens(finalPrompt)
if(numberofTokens>this.modelContextLimit){
    console.log("=======================compressing================")
    const compressData=await compressTMTool.invoke({message:finalPrompt}) as string
    await this.memory.emptyAFileContent()
const now = new Date()
await this.memory.logToArchive("Assistant", compressData, now)
  const docToEmbed=new Document({
    pageContent:compressData,metadata:{title:"user daily log summary"}
  })
  await docEmbeddingMultiVector({
  userId: this.userData.userId,
  allDocs: [docToEmbed]
})
console.log("============ finish compression==========")

}
return{
 prompt:finalPrompt,
 diagnostics:{
    estimateTokens:numberofTokens,
 }
};
}

}

function queryMultiVector(arg0: { userId: string; query: any; }) {
    throw new Error("Function not implemented.");
}
