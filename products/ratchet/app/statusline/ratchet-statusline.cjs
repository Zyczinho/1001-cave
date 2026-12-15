#!/usr/bin/env node
'use strict';
// Claude Code status line for Ratchet. Claude Code passes JSON on stdin; this saves ONLY
// the 5-hour limit (percent + reset time) to %APPDATA%\Ratchet\claude-limit.json, then
// hands the same input to the previous status line command (--wrap <base64url>), so the
// status line you see does not change. Nothing leaves this computer.
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');
const {limitFromStatusline,writeLimit}=require('../claude-limit.cjs');

const FILE=process.env.RATCHET_LIMIT_FILE||path.join(process.env.APPDATA||path.join(os.homedir(),'.ratchet'),'Ratchet','claude-limit.json');

function wrapped(argv){
  const at=argv.indexOf('--wrap');
  if(at<0||at+1>=argv.length)return '';
  return Buffer.from(argv[at+1],'base64url').toString('utf8').trim();
}
async function main(){
  let input='';
  for await(const chunk of process.stdin)input+=chunk;
  const limit=limitFromStatusline(input);
  if(limit){try{writeLimit(FILE,limit);}catch{/* never break the status line */}}
  const command=wrapped(process.argv);
  if(!command)return;
  await new Promise(resolve=>{
    const child=spawn(command,{shell:true,stdio:['pipe','inherit','inherit']});
    child.on('error',()=>resolve());
    child.on('close',code=>{process.exitCode=code??0;resolve();});
    child.stdin.on('error',()=>{});
    child.stdin.end(input);
  });
}
main();
