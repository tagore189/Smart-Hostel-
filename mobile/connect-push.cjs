// Run via Finish-Android.cmd. Pin the EAS version because these CLI modules are internal.
// Never copy the private key into the build, repository, command line, logs, or environment.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createPrivateKey, createHash } = require('node:crypto');
const { expo } = require('./app.json');
let stage = 'locating the pinned Expo CLI';

function loadExpo() {
  const root = process.env.PATH.split(path.delimiter)
    .map(bin => path.resolve(bin, '../eas-cli'))
    .find(dir => fs.existsSync(path.join(dir, 'package.json')) && require(path.join(dir,'package.json')).version === '28.5.0');
  if (!root) throw Error();
  const load = name => require(path.join(root, 'build', name));
  if (load('api').getExpoApiBaseUrl() !== 'https://api.expo.dev') throw Error();
  return {
    Session: load('user/SessionManager').default,
    AppQuery: load('graphql/queries/AppQuery').AppQuery,
    android: load('credentials/android/api/GraphqlClient'),
    read: load('credentials/android/utils/googleServiceAccountKey').readAndValidateServiceAccountKey
  };
}

function pick() {
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$d = New-Object System.Windows.Forms.OpenFileDialog',
    '$d.Title = "Choose NEW Firebase service key to upload to Expo for Smart Hostel"',
    '$d.Filter = "JSON files (*.json)|*.json"',
    '$d.InitialDirectory = Join-Path $HOME Downloads',
    'if ($d.ShowDialog() -eq "OK") { [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::Write($d.FileName) }'
  ].join('; ');
  return execFileSync('powershell.exe',['-NoProfile','-STA','-Command',script],{encoding:'utf8'}).trim();
}

async function setup({Session,AppQuery,android,read},choose=pick) {
  stage = 'checking Expo sign-in and project ownership';
  const session = new Session({setActor(){}});
  const {authenticationInfo,actor} = await session.ensureLoggedInAsync({nonInteractive:true});
  const client = session.getGraphqlClient(authenticationInfo);
  const project = await AppQuery.byIdAsync(client,expo.extra.eas.projectId);
  if (project.fullName !== '@qwertyuiopia/slg-luxury-ladies-pg' ||
      project.id !== '234986b9-0591-421c-a4c4-2c2dd6f5cb7e' ||
      actor.username !== project.ownerAccount.name || project.slug !== expo.slug ||
      expo.android.package !== 'com.tagore189.smarthostel') throw Error();
  const app = {account:project.ownerAccount,projectName:project.slug,androidApplicationIdentifier:expo.android.package};
  console.log('Verified Expo destination',project.fullName,app.androidApplicationIdentifier);
  stage = 'checking the selected Firebase key and project';
  const file = choose();
  if (!file || !path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.json') throw Error();
  const key = read(file);
  if (key.type !== 'service_account' || key.project_id !== 'smart-hostel-432cc' ||
      !key.client_email.endsWith('@smart-hostel-432cc.iam.gserviceaccount.com') ||
      !/^[a-f0-9]{40}$/i.test(key.private_key_id) || createHash('sha256').update(key.private_key_id.slice(0,10)).digest('hex') === '49c53ced97304eaade0993e994ad908865b60969fe68503f0188c6a0c10f3f93' ||
      createPrivateKey(key.private_key).asymmetricKeyType !== 'rsa') throw Error();
  stage = 'checking existing push settings';
  const credentials = await android.createOrGetExistingAndroidAppCredentialsWithBuildCredentialsAsync(client,app);
  if (credentials.app.id !== project.id || credentials.applicationIdentifier !== app.androidApplicationIdentifier) throw Error();
  const matches = item => item?.projectIdentifier === key.project_id && item.clientEmail === key.client_email &&
    item.privateKeyIdentifier === key.private_key_id;
  const current = credentials.googleServiceAccountKeyForFcmV1;
  if (matches(current)) return;
  if (current) {
    stage = 'protecting a different FCM key already assigned in Expo';
    throw Error();
  }
  const keys = await android.getGoogleServiceAccountKeysForAccountAsync(client,app.account);
  stage = 'uploading the selected key to Expo';
  const saved = keys.find(matches) || await android.createGoogleServiceAccountKeyAsync(client,app.account,key);
  if (!matches(saved)) throw Error();
  stage = 'assigning and verifying the FCM V1 credential';
  const updated = await android.updateAndroidAppCredentialsAsync(client,credentials,{googleServiceAccountKeyForFcmV1Id:saved.id});
  if (!matches(updated.googleServiceAccountKeyForFcmV1)) throw Error();
}

module.exports = {setup,loadExpo};
if (require.main === module) {
  Promise.resolve().then(()=>setup(loadExpo())).then(()=>console.log('FCM V1 assignment verified in Expo.'))
    .catch(()=>{console.error('Stopped while '+stage+'. No APK build was submitted.');process.exitCode=1});
}
