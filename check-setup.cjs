const {setup}=require('./mobile/connect-push.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {expo}=require('./mobile/app.json');
const private_key=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'});
function fixture(){
  const key={type:'service_account',project_id:'smart-hostel-432cc',client_email:'fixture@smart-hostel-432cc.iam.gserviceaccount.com',private_key_id:'1'.repeat(40),private_key};
  const stored={id:'stub',projectIdentifier:key.project_id,privateKeyIdentifier:key.private_key_id,clientEmail:key.client_email};
  const project={slug:expo.slug,id:expo.extra.eas.projectId,fullName:'@qwertyuiopia/'+expo.slug,ownerAccount:{name:'qwertyuiopia'}};
  const credentials={app:project,applicationIdentifier:expo.android.package};
  const calls=[];
  const deps={Session:class {ensureLoggedInAsync(){return {actor:{username:project.ownerAccount.name}}}getGraphqlClient(){return {}}},
    AppQuery:{byIdAsync:()=>project},read:()=>key,
    android:{createOrGetExistingAndroidAppCredentialsWithBuildCredentialsAsync:()=>credentials,
    getGoogleServiceAccountKeysForAccountAsync:()=>[],
    createGoogleServiceAccountKeyAsync:()=>{calls.push('upload');return stored},
    updateAndroidAppCredentialsAsync:(_c,_a,data)=>{assert.deepEqual(data,{googleServiceAccountKeyForFcmV1Id:'stub'});calls.push('assign');return {googleServiceAccountKeyForFcmV1:stored}}}};
  return {run:()=>setup(deps,()=>require('path').resolve('fixture.json')),credentials,calls,key,stored,project,deps}
}
test('uploads and assigns once',async()=>{const f=fixture();await f.run();assert.deepEqual(f.calls,['upload','assign'])})
test('reuses uploaded key',async()=>{const f=fixture();f.deps.android.getGoogleServiceAccountKeysForAccountAsync=()=>[f.stored];await f.run();assert.deepEqual(f.calls,['assign'])})
test('repeated run leaves assigned key alone',async()=>{const f=fixture();f.credentials.googleServiceAccountKeyForFcmV1=f.stored;await f.run();assert.deepEqual(f.calls,[])})
for(const [label,change] of Object.entries({
  'unrelated Expo project':f=>f.project.id='unrelated',
  'wrong application':f=>f.credentials.applicationIdentifier='other',
  'wrong Firebase project':f=>f.key.project_id='unrelated',
  'other existing key':f=>f.credentials.googleServiceAccountKeyForFcmV1={id:'other'},
  'invalid key':f=>f.key.private_key='invalid'
}))test('blocks '+label,async()=>{const f=fixture();change(f);await assert.rejects(f.run);assert.deepEqual(f.calls,[])})
