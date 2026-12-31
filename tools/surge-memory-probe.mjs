import {execFileSync} from 'node:child_process';
import {isAbsolute} from 'node:path';

// Measure the same fixture with macOS or the iOS Simulator framework. Only
// accept an explicitly selected, already running simulator. Never boot, reset,
// install software on, or change settings of an existing device.
export function compileProbe(source,exe) {
  const id=process.env.SPOTIFYLYRICS_SIMULATOR;
  const set=process.env.SPOTIFYLYRICS_SIMULATOR_SET;
  const opts={encoding:'utf8',timeout:30000};
  const run=(cmd,args)=>execFileSync(cmd,args,opts);
  let platform='macOS JavaScriptCore '+process.arch;
  let invoke=args=>run(exe,args);
  const common=['-O2','-Wall','-Wextra','-framework','JavaScriptCore',source,'-o',exe];
  if (set && (!id || !isAbsolute(set))) throw Error('Specify a simulator UUID and an absolute device-set path');
  if (id) {
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) throw Error('Explicit simulator UUID required');
    const control=['simctl',...(set?['--set',set]:[])];
    const list=JSON.parse(run('xcrun',[...control,'list','devices','-j'])).devices;
    let target;
    for (const [runtime,devices] of Object.entries(list)) {
      const version=/\.SimRuntime\.iOS-(\d+(?:-\d+)*)$/.exec(runtime);
      if (!version) continue;
      const device=devices.find(d=>d.udid.toUpperCase()===id.toUpperCase() && d.state==='Booted' && d.isAvailable);
      if (!device) continue;
      const type=/\.SimDeviceType\.((?:iPhone|iPad)[\w-]*)$/.exec(device.deviceTypeIdentifier);
      if (!type) continue;
      target='iOS '+version[1].replaceAll('-','.')+' Simulator ('+type[1].replaceAll('-',' ')+')';
    }
    if (!target) throw Error('The requested iOS Simulator is not running');
    const arch={arm64:'arm64',x64:'x86_64'}[process.arch];
    if (!arch) throw Error('Unsupported Simulator architecture');
    run('xcrun',['--sdk','iphonesimulator','clang','-target',arch+'-apple-ios18.0-simulator',...common]);
    platform=target+' JavaScriptCore '+arch;
    invoke=args=>run('xcrun',[...control,'spawn',id,exe,...args]);
  } else {
    const sdk=run('xcrun',['--sdk','macosx','--show-sdk-path']).trim();
    run('clang',['-isysroot',sdk,...common]);
  }
  return {platform,probe:args=>JSON.parse(invoke(args))};
}
