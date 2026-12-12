import {test,expect} from '@playwright/test';

test('production homepage lists communities and opens a refreshable navigation page',async({page,request})=>{
  const root='/community-navigate/';
  const community=root+'sterling-villa-grande/';
  const manifest=root+'communities/sterling-villa-grande/';
  const packageRequests:string[]=[];
  page.on('request',req=>{
    if (new URL(req.url()).pathname.startsWith(manifest)) packageRequests.push(req.url());
  });
  expect((await page.goto(root))?.ok()).toBeTruthy();
  await expect(page.getByRole('heading',{name:'Community Navigate',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Available communities'})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Destination'})).toHaveCount(0);
  expect((await page.reload())?.ok()).toBeTruthy();
  const link=page.getByRole('link',{name:/Sterling Villa Grande/});
  await expect(link).toHaveAttribute('href',community);
  expect(packageRequests).toEqual([]);
  await link.click();
  await expect(page.getByRole('heading',{name:'Sterling Villa Grande'})).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(community);
  expect((await page.reload())?.ok()).toBeTruthy();
  await expect(page.getByRole('combobox',{name:'Destination'})).toBeVisible();
  expect((await request.get(root+'missing-community/')).status()).toBe(404);
  expect((await (await request.get(manifest+'community.json')).json()).id).toBe('sterling-villa-grande');
  const map=await request.get(manifest+'map.geojson');
  expect(map.ok()).toBeTruthy();
  expect((await map.json()).type).toBe('FeatureCollection');
});

test('direct community URL, rendered map, unresolved villa and simulated preview',async({page})=>{
  await page.goto('/community-navigate/sterling-villa-grande/');
  await expect(page.getByRole('heading',{name:'Sterling Villa Grande'})).toBeVisible();
  await expect(page.locator('.map-canvas')).toHaveAttribute('data-ready','true',{timeout:20_000});
  await expect(page.locator('.map-canvas')).toBeVisible();
  expect((await page.locator('.map-canvas').boundingBox())!.height).toBeGreaterThan(300);
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('C122');
  await page.getByRole('option',{name:/C122/}).click();
  await expect(page.getByText(/Navigation unavailable/)).toBeVisible();
  await input.fill('B73');
  await input.press('Enter');
  await expect(page.getByRole('heading',{name:'Villa B73'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Start live navigation'})).toBeDisabled();
  await page.getByRole('button',{name:'Fit route'}).click();
  await page.getByRole('button',{name:'Simulate GPS'}).click();
  await expect(page.getByText('GPS simulation')).toBeVisible();
  await expect(page.getByText(/Reported accuracy/)).toBeVisible();
  await page.getByRole('button',{name:'Stop simulation'}).click();
  await expect(page.getByRole('button',{name:'Simulate GPS'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('permission denial preserves route preview',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator.geolocation,'watchPosition',{value:(_ok:unknown, fail:(error:{code:number})=>void)=>{
      setTimeout(()=>fail({code:1}),0);
      return 7;
    }});
  });
  await page.goto('/community-navigate/sterling-villa-grande/');
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('B73');
  await input.press('Enter');
  await page.getByRole('checkbox',{name:/permission to enter/}).check();
  await page.getByRole('button',{name:'Start live navigation'}).click();
  await expect(page.getByRole('alert')).toContainText('permission was denied');
  await expect(page.getByText('Route steps')).toBeVisible();
});

test('accepted pilot can receive a live browser location',async({page,context})=>{
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({longitude:77.759538,latitude:13.0112977,accuracy:4});
  await page.goto('/community-navigate/sterling-villa-grande/');
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('B73');
  await input.press('Enter');
  await page.getByRole('checkbox',{name:/permission to enter/}).check();
  await page.getByRole('button',{name:'Start live navigation'}).click();
  await expect(page.getByText('Reported accuracy ±4 m')).toBeVisible();
  await page.getByRole('button',{name:'Stop navigation'}).click();
  await expect(page.getByRole('button',{name:'Start live navigation'})).toBeVisible();
});
