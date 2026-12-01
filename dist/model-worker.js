// This worker is constructed only after a visitor requests a WebGPU AI brief.
self.onmessage=async({data})=>{
  try{
    const {CreateMLCEngine}=await import("https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js");
    const engine=await CreateMLCEngine("Qwen2.5-0.5B-Instruct-q4f32_1-MLC",{
      initProgressCallback:p=>self.postMessage({status:p.text||"Preparing browser model…"})
    });
    const response=await engine.chat.completions.create({
      messages:[{role:"user",content:data.prompt}],temperature:0,max_tokens:110,
      response_format:{type:"json_object",schema:JSON.stringify({type:"object",
        properties:{indicators:{type:"array",items:{type:"string",enum:data.ids},minItems:1,maxItems:3}},
        required:["indicators"],additionalProperties:false})}
    });
    self.postMessage({indicators:JSON.parse(response.choices[0].message.content).indicators});
  }catch(error){
    const message=String(error?.message||error).replace(/https?:\/\/\S+/g,"model file").slice(0,220);
    self.postMessage({error:"Browser model unavailable. "+message});
  }
};
