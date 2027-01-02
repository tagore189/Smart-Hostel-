export async function portfolios(request:any,assert:any,legacy:string,settings:any){
 const signup=(body:any)=>request('/auth/register-owner',{method:'POST',body:JSON.stringify(body)})
 const data={name:'First Owner',email:'first.owner@example.org',phone:'9210010010',password:'LocalOnly789',hostelName:'Maple House',city:'Pune'}
 const call=(key:string,path:string,site?:string,body?:any,method=body?'POST':'GET')=>request(path,{method,headers:{Authorization:'Bearer '+key,...(site?{'X-Hostel':site}:{})},body:body?JSON.stringify(body):undefined})
 const overview='/admin/owner/overview'
 const a=(await signup(data)).data
 const b=(await signup({...data,name:'Second Owner',email:'second.owner@example.org',phone:'9210010011'})).data
 if(!a.success||!b.success) throw Error(a.message||b.message)
 assert(a.success&&b.success&&a.user.hostel!==b.user.hostel,'Matching hostel names get independent portfolios')
 assert(!a.user.passwordHash&&a.user.settings.city==='Pune'&&!a.user.settings.pincode,'Owner response has no password hash or preset address')
 assert((await signup(data)).status===409,'Duplicate signup refused')
 assert((await signup({...data,hostel:a.user.hostel,role:'RESIDENT'})).status===400,'No public resident signup or property claim')
 assert((await signup({...data,password:'short'})).status===400,'Weak signup password rejected')
 const other=await call(a.token,'/admin/owner/hostels',undefined,{...settings,portfolio:b.user.hostel})
 const site=other.data.data?.hostel
 assert(site&&site!==a.user.hostel,'Owner can create another site')
 const first=(await call(a.token,overview)).data.data.sites
 const second=(await call(b.token,overview)).data.data.sites
 assert(first.length===2&&second.length===1&&second[0].hostel===b.user.hostel,'Each portfolio lists only its own sites')
 assert((await call(a.token,'/auth/me',site)).data.user.hostel===site,'Owner can select own second property')
 assert((await call(b.token,overview,site)).status===403,'Second owner blocked from first portfolio')
 assert((await call(b.token,'/admin/owner/settings',a.user.hostel,settings,'PUT')).status===403,'Cross-owner edits blocked')
 assert((await call(legacy,overview,site)).status===403,'Legacy owner cannot enter new portfolio')
 assert((await call(a.token,'/auth/me','primary')).status===403,'Public owner cannot select legacy property')
 assert((await call(a.token,'/admin/rooms',b.user.hostel)).status===403,'Cross-owner room access blocked')
}
