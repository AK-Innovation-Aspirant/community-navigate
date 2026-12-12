import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir:'tests/browser',
  timeout:45_000,
  expect:{timeout:12_000},
  use:{
    baseURL:'http://127.0.0.1:4173',
    launchOptions:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']},
  },
  projects:[
    {name:'phone',use:{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}},
    {name:'small-phone',use:{viewport:{width:320,height:650},isMobile:true,hasTouch:true}},
  ],
  webServer:{command:'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',url:'http://127.0.0.1:4173'},
});
