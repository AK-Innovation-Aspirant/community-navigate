import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cell=value=>`"${String(value??'').replaceAll('"','""')}"`;
const groupName=r=>[r.target,r.engine,r.method,r.mode].join('/');
const kind=r=>r.result==='visible'?'visible':r.result==='unavailable'?'unavailable':'unexpected';

export async function renderReports(out,ids,results,metadata) {
  const list=(rows,key)=>[...new Set(rows.map(r=>r[key]).filter(Boolean))].join(' / ');
  const statuses=rows=>Object.entries(Object.groupBy(rows,kind)).map(([k,v])=>`${k} ${v.length}`).join('; ');
  const headers=['Villa ID','Deployed routing result','Local routing result','Chromium dropdown result','Chromium Enter result',
    'WebKit dropdown result','WebKit Enter result','Route visibility','Route distance','Destination correctness','Map framing',
    'Map identification','Destination confidence','Failure category','Root cause'];
  const matrix=ids.map(id=>{
    const rows=results.filter(r=>r.id===id);
    const perTarget=target=>statuses(rows.filter(r=>r.target===target));
    const perBrowser=(engine,method)=>['deployed','local'].map(target=>
      `${target}: ${statuses(rows.filter(r=>r.target===target && r.engine===engine && r.method===method))}`).join(' | ');
    const trialCount=rows.length;
    const visibility=rows.filter(r=>r.blue>0).length;
    const releaseGap=rows.some(r=>r.target==='deployed' && !r.expectedApproach) &&
      rows.some(r=>r.target==='local' && r.expectedApproach);
    if(releaseGap) {
      rows.push({category:'Deployment or caching discrepancy',
        cause:'The audited deployed bundle lacks the locally recovered approach. The working-tree bundle is newer than the deployed commit.'});
    }
    return [id,perTarget('deployed'),perTarget('local'),perBrowser('chromium','dropdown'),perBrowser('chromium','enter'),
      perBrowser('webkit','dropdown'),perBrowser('webkit','enter'),`${visibility}/${trialCount} trials painted blue`,
      ['deployed','local'].map(target=>`${target}: ${list(rows.filter(r=>r.target===target),'distance')||'—'}`).join(' | '),
      `${rows.filter(r=>r.destination && r.selected===id).length}/${trialCount} correct or correctly unavailable`,
      `${rows.filter(r=>r.frame).length}/${trialCount} in frame`, list(rows,'identified'),list(rows,'confidence'),list(rows,'category'),list(rows,'cause')];
  });
  const writeCSV=(file,rows)=>writeFile(join(out,file),rows.map(row=>row.map(cell).join(',')).join('\n')+'\n');
  const isVilla=id=>results.some(row=>row.id===id && row.destinationKind==='villa');
  await writeCSV('villa-audit.csv',[headers,...matrix.filter(([id])=>isVilla(id))]);
  const destinationHeaders=['Destination ID',...headers.slice(1)];
  await writeCSV('destination-audit.csv',[destinationHeaders,...matrix]);
  const trials=['id','destinationKind','target','engine','method','mode','result','category','cause','expectedApproach','confidence','distance','selected','identified',
    'destination','frame','blue','painted','samples','orange','stray','routePoints','appAsset','screenshot'];
  await writeFile(join(out,'trials.csv'),[trials,...results.map(r=>trials.map(field=>r[field]))].map(row=>row.map(cell).join(',')).join('\n')+'\n');
  const data={};
  for(const target of Object.keys(metadata.targets)) {
    const rows=results.filter(r=>r.target===target);
    const byVilla=Object.groupBy(rows,r=>r.id);
    data[target]={trials:rows.length,visibleTrials:rows.filter(r=>r.result==='visible').length,
      unavailableTrials:rows.filter(r=>r.result==='unavailable').length,unexpectedTrials:rows.filter(r=>r.result==='unexpected').length,
      allVisible:Object.entries(byVilla).filter(([,r])=>r.every(x=>x.result==='visible')).map(([id])=>id),
      villaSpecific:Object.entries(byVilla).filter(([,r])=>r.every(x=>x.destinationKind==='villa' && x.result==='visible' && x.confidence!=='road-level')).map(([id])=>id),
      places:Object.entries(byVilla).filter(([,r])=>r.every(x=>x.destinationKind!=='villa' && x.result==='visible' && x.confidence!=='road-level')).map(([id])=>id),
      roadLevel:Object.entries(byVilla).filter(([,r])=>r.every(x=>x.result==='visible' && x.confidence==='road-level')).map(([id])=>id),
      exclusions:Object.entries(byVilla).filter(([,r])=>r.every(x=>x.result==='unavailable')).map(([id])=>id),
      unexpected:[...new Set(rows.filter(r=>r.result==='unexpected').map(r=>r.id))]};
  }
  await writeFile(join(out,'summary.json'),JSON.stringify(data,null,2));
  const releaseGaps=ids.filter(id=>data.deployed?.exclusions.includes(id) && data.local?.allVisible.includes(id));
  const differences=Object.keys(metadata.targets.deployed?.hashes ?? {}).filter(file=>
    metadata.targets.local?.hashes && metadata.targets.deployed.hashes[file]!==metadata.targets.local.hashes[file]);
  const failures=results.filter(r=>r.result==='unexpected');
  const replays=results.flatMap(r=>(r.priorAttempts ?? []).map(attempt=>({attempt,result:r.result})));
  const previewRetries=replays.filter(({attempt})=>attempt.target==='local' && /connection refused/i.test(attempt.cause));
  const mapReplays=replays.filter(({attempt})=>attempt.target==='deployed' && attempt.stage==='render');
  const transient=results.filter(r=>r.firstFrame && !r.firstFrame.destination && r.destination &&
    r.firstFrame.blue>0 && r.firstFrame.orange);
  const focus=results.filter(r=>r.screenshot && (r.result==='unexpected'||(r.destinationKind!=='villa'||['A1','A2','A3'].includes(r.id))));
  const issue=(r)=>`<details><summary>${escape(r.id)} · ${escape(groupName(r))} · ${escape(r.result)}</summary>
  <p>${escape(r.cause || r.distance)}</p><p>Reproduce by opening the ${escape(r.target)} community in ${escape(r.engine)}, searching for ${escape(r.id)} and using ${escape(r.method)} in a ${escape(r.mode)} page flow. The sequential flow visits IDs in catalogue order, restarting the session at any resumed checkpoint.</p>
  <pre>${escape(JSON.stringify(r.diagnostics,null,2))}</pre>${r.screenshot?`<a href="${escape(r.screenshot)}"><img src="${escape(r.screenshot)}" alt="${escape(r.id)} browser capture" loading="lazy"></a>`:''}</details>`;
  const table=(headers,rows)=>`<div class="table"><table><thead><tr>${headers.map(h=>`<th>${escape(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${escape(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  await writeFile(join(out,'report.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Sterling browser audit</title><style>
  body{font:16px/1.5 system-ui;background:#fafaf5;color:#19362e;margin:24px auto;padding:0 16px;max-width:1280px}
  .table{overflow:auto}table{border-collapse:collapse;font-size:13px}td,th{padding:8px;text-align:left;border:1px solid #b7c5ba;min-width:85px}
  th{background:#e6eee3}img{max-width:320px;width:100%}details{margin:8px 0}summary{cursor:pointer}pre{white-space:pre-wrap}
  </style><main><h1>Sterling end-to-end browser audit</h1>
  <p>${ids.length} destinations and ${results.length} browser trials. Deployed commit ${escape(metadata.deployment.sha || 'unavailable from GitHub API')}.</p>
  <p>Pixel checks read the painted MapLibre WebGL framebuffer, compare blue route coverage and the orange destination marker with the selected destination, and check the camera bounds. Fresh trials reload the document, with an initial cache-busting URL for each browser session. Sequential trials keep the previous destination selected.</p>
  <p><a href="destination-audit.csv">Destination audit CSV</a> · <a href="villa-audit.csv">Villa audit CSV</a> · <a href="trials.csv">Trial CSV</a> · <a href="results.json">Raw results</a> · <a href="deployment.json">Commit, asset and data hashes</a></p>
  ${table(['Target','Trials','Visible trials','Villa-specific routes','Other specific destinations','Road-level previews','Expected exclusions','Unexpected trials'],Object.entries(data).map(([k,v])=>
    [k,v.trials,v.visibleTrials,v.villaSpecific.length,v.places.length,v.roadLevel.length,v.exclusions.join(', '),v.unexpectedTrials]))}
  <h2>Deployment comparison</h2>
  <p>Deployed-only exclusions recovered by the local bundle: ${escape(releaseGaps.join(', ') || 'none')}.</p>
  <p>Community package files with different hashes: ${escape(differences.join(', ') || 'none')}.</p>
  <h2>Failures and selected destination evidence</h2><p>${failures.length} unexpected results.</p>
  ${[...new Set([...failures,...focus])].map(issue).join('')}
  <h2>Diagnostic replays</h2>
  <p>${previewRetries.length} local attempts required replay after a preview connection refusal. Raw JSON retains the original attempt, error and screenshot path. ${transient.length} initial frame reads disagreed with already painted blue and orange pixels before the follow-up read confirmed the destination. Both frame readings are retained in the raw results.</p>
  ${mapReplays.map(({attempt,result})=>`<p>Replay result for ${escape(attempt.id)} · ${escape(groupName(attempt))}: ${escape(result)}.</p>${issue(attempt)}`).join('')}
  <h2>Destination results</h2>${table(destinationHeaders,matrix)}</main>`);
}
