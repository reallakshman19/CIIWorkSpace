import {dynamicCandidates,approveDynamic} from './dynamic-connectors.mjs';
self.onmessage=({data})=>{try{const task=data.kind==='approve'?approveDynamic:dynamicCandidates;self.postMessage({result:task(...data.args)})}catch(e){self.postMessage({error:e.message??String(e)})}};
