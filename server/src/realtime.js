
import {WebSocketServer,WebSocket} from "ws";
import {createClient} from "redis";
const clients=new Map(); let pub,sub;
const send=(ws,obj)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));};
function deliver(id,event){
 for(const ws of clients.get(String(id))||[]){
  if(ws.buffering) ws.buffer.push(event);
  else send(ws,event);
 }
}
export async function setupRealtime(server){
 const wss=new WebSocketServer({noServer:true});
 if(process.env.REDIS_URL){
  pub=createClient({url:process.env.REDIS_URL});sub=pub.duplicate();
  pub.on("error",e=>console.error("Redis publisher:",e.message));sub.on("error",e=>console.error("Redis subscriber:",e.message));
  await pub.connect();await sub.connect();
  await sub.pSubscribe("krikbuzz:match:*",(message,channel)=>{let data;try{data=JSON.parse(message)}catch{return}deliver(channel.split(":").at(-1),data)});
 }
 server.on("upgrade",(req,socket,head)=>{
  const url=new URL(req.url,"http://localhost");if(url.pathname!=="/ws"){socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req));
 });
 wss.on("connection",async(ws,req)=>{
  const url=new URL(req.url,"http://localhost"),id=url.searchParams.get("matchId")||"demo",since=Math.max(0,Number(url.searchParams.get("since")||0));
  if(!clients.has(id))clients.set(id,new Set());clients.get(id).add(ws);
  ws.matchId=id;ws.buffering=true;ws.buffer=[];
  try{
   const {Ball}=await import("./models.js");
   const replay=await Ball.find({matchId:id,seq:{$gt:since}}).sort({seq:1}).lean();
   let cursor=since;
   for(const b of replay){send(ws,{type:"ball",...b});cursor=Math.max(cursor,b.seq)}
   ws.buffer.sort((a,b)=>(a.seq||0)-(b.seq||0));
   for(const event of ws.buffer){
    if(event.type!=="ball"||event.seq>cursor){send(ws,event);if(event.type==="ball")cursor=event.seq}
   }
  }catch{send(ws,{type:"error",message:"Unable to replay match feed"})}
  ws.buffering=false;ws.buffer=[];
  ws.on("close",()=>clients.get(id)?.delete(ws));
 });
}
export async function broadcast(matchId,event){
 const id=String(matchId);
 if(pub)await pub.publish(`krikbuzz:match:${id}`,JSON.stringify(event));
 else deliver(id,event);
}
