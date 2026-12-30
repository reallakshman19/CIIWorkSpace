// Browser uploads never leave the local machine. Static hosting has no Python endpoint.
export function loopbackRuntime(location=globalThis.location){
  return !location || (location.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname));
}
export function requireLoopbackRuntime(location=globalThis.location){
  if(!loopbackRuntime(location))throw Error('This operation needs the local Workbench launcher. GitHub Pages does not run Python or OCR. Download the repository and run Launch_Local_Preview.cmd. No input was uploaded.');
}
