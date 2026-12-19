const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Max-Age": "86400"
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{...CORS,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const encoder = new TextEncoder();
function b64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
function fromB64(s) { return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); }
async function hashToken(token) { const d=await crypto.subtle.digest("SHA-256",encoder.encode(token)); return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join(""); }
async function passwordHash(password, saltB64) {
  const key=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:fromB64(saltB64),iterations:120000,hash:"SHA-256"},key,256);
  return b64(bits);
}
function validUsername(s) { return typeof s==="string" && /^[\p{L}\p{N}_-]{2,24}$/u.test(s); }
function hasRealContactRisk(p) {
  const text=[p.name,p.content,p.contact,p.phone].join(" ");
  return /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text) || /(?:\+?\d[\d\s-]{7,}\d)/.test(text) || /\b\d{17}[\dXx]\b/.test(text);
}
async function readBody(req) { try { return await req.json(); } catch { return null; } }
async function authUser(req, env) {
  const m=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i); if(!m) return null;
  const h=await hashToken(m[1]);
  const row=await env.DB.prepare("SELECT users.username AS username FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>? LIMIT 1").bind(h,Date.now()).first();
  return row?.username || null;
}
function postFromRow(r) { return {id:r.id,author:r.author,name:r.name,gender:r.gender||"",birth:r.birth||"",missingTime:r.missing_time||"",publishedAt:r.published_at,views:r.views||1,photo:r.photo||"",content:r.content||"",contact:r.contact||"",phone:r.phone||"",builtin:false}; }
export default {
 async fetch(request, env) {
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers:CORS});
  const url=new URL(request.url), path=url.pathname;
  if(path==="/" || path==="/health") return json({success:true,server:"雾溪县寻人信息网云端服务器",database:!!env.DB,message:"服务器运行正常"});
  if(!env.DB) return json({success:false,error:"D1 数据库绑定缺失，请将 D1 数据库绑定名称设为 DB。"},500);
  try {
   if(path==="/api/register" && request.method==="POST") {
    const b=await readBody(request); if(!b || !validUsername(b.username) || typeof b.password!=="string" || b.password.length<8 || b.password.length>128) return json({success:false,error:"用户名须为 2-24 位字母、数字、下划线或连字符，密码至少 8 位。"},400);
    const exists=await env.DB.prepare("SELECT id FROM users WHERE username=?").bind(b.username).first(); if(exists) return json({success:false,error:"这个用户名已经注册，请换一个。"},409);
    const salt=crypto.getRandomValues(new Uint8Array(16)); const saltB64=b64(salt); const passHash=await passwordHash(b.password,saltB64);
    const id=crypto.randomUUID(); await env.DB.prepare("INSERT INTO users(id,username,password_salt,password_hash,created_at) VALUES(?,?,?,?,?)").bind(id,b.username,saltB64,passHash,Date.now()).run();
    const token=b64(crypto.getRandomValues(new Uint8Array(32))); const th=await hashToken(token);
    await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(th,id,Date.now()+30*86400000).run();
    return json({success:true,username:b.username,token});
   }
   if(path==="/api/login" && request.method==="POST") {
    const b=await readBody(request); if(!b || typeof b.username!=="string" || typeof b.password!=="string") return json({success:false,error:"请输入用户名和密码。"},400);
    const u=await env.DB.prepare("SELECT id,username,password_salt,password_hash FROM users WHERE username=?").bind(b.username).first();
    if(!u || await passwordHash(b.password,u.password_salt)!==u.password_hash) return json({success:false,error:"用户名或密码错误。"},401);
    const token=b64(crypto.getRandomValues(new Uint8Array(32))); const th=await hashToken(token);
    await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(th,u.id,Date.now()+30*86400000).run();
    return json({success:true,username:u.username,token});
   }
   if(path==="/api/posts" && request.method==="GET") {
    const {results}=await env.DB.prepare("SELECT * FROM posts ORDER BY created_at DESC LIMIT 500").all();
    return json({success:true,posts:results.map(postFromRow)});
   }
   if(path==="/api/posts" && request.method==="POST") {
    const username=await authUser(request,env); if(!username) return json({success:false,error:"登录状态已失效，请重新登录。"},401);
    const p=await readBody(request); if(!p || p.fictionalConfirmed!==true) return json({success:false,error:"必须确认内容为虚构演绎。"},400);
    for(const k of ["name","content"]) if(typeof p[k]!=="string" || !p[k].trim()) return json({success:false,error:"姓名和详细情况不能为空。"},400);
    if(hasRealContactRisk(p)) return json({success:false,error:"内容疑似包含真实联系方式或个人识别号码。本网站仅供虚构演绎，请删除这些内容。"},400);
    if(p.name.length>40 || p.content.length>5000 || String(p.photo||"").length>350000 || String(p.contact||"").length>40 || String(p.phone||"").length>40) return json({success:false,error:"内容或图片过大，请缩小后再提交。"},413);
    const id=crypto.randomUUID(), publishedAt=String(p.publishedAt||new Date().toISOString().slice(0,16).replace("T"," "));
    await env.DB.prepare("INSERT INTO posts(id,author,name,gender,birth,missing_time,published_at,views,photo,content,contact,phone,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
     .bind(id,username,p.name.trim(),String(p.gender||""),String(p.birth||""),String(p.missingTime||""),publishedAt,1,String(p.photo||""),p.content.trim(),String(p.contact||"虚构联系人"),String(p.phone||""),Date.now()).run();
    const row=await env.DB.prepare("SELECT * FROM posts WHERE id=?").bind(id).first(); return json({success:true,post:postFromRow(row)},201);
   }
   const del=path.match(/^\/api\/posts\/([a-f0-9-]+)$/i);
   if(del && request.method==="DELETE") {
    const username=await authUser(request,env); if(!username) return json({success:false,error:"登录状态已失效，请重新登录。"},401);
    const result=await env.DB.prepare("DELETE FROM posts WHERE id=? AND author=?").bind(del[1],username).run();
    if(!result.meta.changes) return json({success:false,error:"信息不存在，或你没有删除权限。"},404);
    return json({success:true});
   }
   return json({success:false,error:"接口不存在。"},404);
  } catch(e) { return json({success:false,error:"服务器内部错误："+(e?.message||"unknown")},500); }
 }
};
