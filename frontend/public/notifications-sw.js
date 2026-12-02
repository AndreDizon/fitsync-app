self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('message',event=>{
 if(event.data==='fitsync-personalized-test-check')event.ports[0]?.postMessage('fitsync-personalized-test-ready')
})
self.addEventListener('push',event=>{
 let payload
 try{payload=event.data?.json()}catch{}
 if(payload?.type==='fitsync-android-pilot'){
  if(!Number.isFinite(payload.expiresAt)||Date.now()>=payload.expiresAt)return
  event.waitUntil(self.registration.showNotification(payload.title,{
   body:payload.body,
   icon:'/mascot/optimized/fox-logo-192.webp',
   tag:payload.tag,
   data:{target:payload.target},
  }))
  return
 }
 if(payload?.type!=='fitsync-android-test')return
 event.waitUntil(self.registration.showNotification('FitSync test notification',{
  body:typeof payload.body==='string'&&payload.body.trim()?payload.body:'Closed-app notifications are working on this device.',
  icon:'/mascot/optimized/fox-logo-192.webp',
  tag:'fitsync:android-push-test',
  data:{androidTest:true},
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 if(event.notification.data?.androidTest){
  event.waitUntil((async()=>{
   const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
   const client=windows.find(value=>value.url===new URL('/',self.location.origin).href)
   if(client)await client.focus()
   else await self.clients.openWindow('/')
  })())
  return
 }
 const target=event.notification.data?.target
 if(!target||!['plans','progress','social'].includes(target.page))return
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const client=windows.find(value=>new URL(value.url).origin===self.location.origin);if(client){await client.focus();client.postMessage({type:'fitsync-notification-open',target})}else await self.clients.openWindow('/?notification='+encodeURIComponent(JSON.stringify(target)))})())
})
