import {defineConfig} from '@playwright/test';
import {resolve} from 'node:path';
export default defineConfig({
  testDir:'./e2e',timeout:300_000,expect:{timeout:20_000},fullyParallel:false,workers:1,
  reporter:[['list'],['html',{open:'never'}]],
  use:{baseURL:'http://localhost:3000',viewport:{width:1440,height:1000},launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:process.env.PLAYWRIGHT_CHROMIUM_ARGS?JSON.parse(process.env.PLAYWRIGHT_CHROMIUM_ARGS):undefined},video:'on',screenshot:'only-on-failure',trace:'retain-on-failure'},
  webServer:{command:'npm start',url:'http://localhost:3000',reuseExistingServer:!process.env.CI,timeout:60_000,env:{DATA_DIR:resolve('test-results/e2e-data'),NEXT_TELEMETRY_DISABLED:'1'}},
});
