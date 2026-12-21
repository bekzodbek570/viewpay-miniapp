// The fallback path sends 40 ms of mono speech per packet, at 16 kHz.
class VoiceFrames extends AudioWorkletProcessor {
  constructor(){
    super();
    this.samples=new Int16Array(640);
    this.index=this.total=this.count=this.phase=0;
  }
  process(inputs){
    const channel=inputs[0]?.[0];
    if(!channel)return true;
    for(const sample of channel){
      this.total+=sample;this.count++;this.phase+=16000;
      if(this.phase<sampleRate)continue;
      this.phase-=sampleRate;
      this.samples[this.index++]=Math.max(-1,Math.min(1,this.total/this.count))*32767;
      this.total=this.count=0;
      if(this.index===640){
        this.port.postMessage(this.samples.buffer,[this.samples.buffer]);
        this.samples=new Int16Array(640);this.index=0;
      }
    }
    return true;
  }
}
registerProcessor('vibe-speech',VoiceFrames);
