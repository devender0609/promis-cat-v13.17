"use client";
import React, { useEffect, useState } from "react";

class ErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state={hasError:false,err:null}; }
  static getDerivedStateFromError(err){ return {hasError:true, err}; }
  componentDidCatch(err, info){ if (typeof window !== "undefined") console.error(err, info); }
  render(){ if(this.state.hasError){ return <div className="p-4 text-red-700 bg-red-50 rounded-xl">Something went wrong loading this section.</div>; }
           return this.props.children; }
}

import { Bar, Line } from "react-chartjs-2";
import jsPDF from "jspdf";
import "chart.js/auto";
import QRCode from "qrcode.react";

/** Domains **/
const domains = [
  "Physical Function",
  "Pain Interference",
  "Fatigue",
  "Anxiety",
  "Depression",
  "Ability to Participate in Social Roles",
];

const itemBanks = {
  "Physical Function": [
    "Are you able to walk a mile?",
    "Can you climb one flight of stairs?",
    "Can you carry groceries?",
    "Can you stand for one hour?",
    "Can you bend over and pick up something?",
    "Can you get in and out of a car?",
    "Can you lift 10 pounds?",
    "Can you dress yourself without help?"
  ],
  "Pain Interference": [
    "How much did pain interfere with your day-to-day activities?",
    "How much did pain interfere with your work around the home?",
    "How much did pain interfere with social activities?",
    "How much did pain interfere with your enjoyment of life?",
    "How much did pain make it hard to concentrate?",
    "How much did pain affect your sleep?",
    "How much did pain affect your mood?"
  ],
  "Fatigue": [
    "I feel tired.",
    "I have trouble starting things because I am tired.",
    "I feel exhausted.",
    "I feel fatigued when I wake up.",
    "I am too tired to enjoy things I like.",
    "I feel tired even after resting."
  ],
  "Anxiety": [
    "I felt nervous.",
    "I felt worried.",
    "I felt fearful.",
    "I had difficulty relaxing.",
    "I felt uneasy.",
    "I worried about many things."
  ],
  "Depression": [
    "I felt sad.",
    "I had trouble enjoying things I used to.",
    "I felt hopeless.",
    "I felt worthless.",
    "I felt like a failure.",
    "I had thoughts that I would be better off dead."
  ],
  "Ability to Participate in Social Roles": [
    "I am able to do my usual work.",
    "I am able to participate in social activities.",
    "I am satisfied with my social roles.",
    "I am able to do things for my family.",
    "I am able to spend time with friends.",
    "I am able to fulfill my responsibilities."
  ],
};

const responseOptions = ["Never", "Rarely", "Sometimes", "Often", "Always"];
const symptomDomains = new Set(["Fatigue","Pain Interference","Anxiety","Depression"]);
const functionDomains = new Set(["Physical Function","Ability to Participate in Social Roles"]);
const toCentered = (r)=> r-3;
const tFromResponses = (arr)=> Math.round(50 + 10 * (arr.map(toCentered).reduce((a,b)=>a+b,0)/arr.length));
const variance=(vals)=>{ const m=vals.reduce((a,b)=>a+b,0)/vals.length; return vals.reduce((a,b)=>a+Math.pow(b-m,2),0)/vals.length; };
function shuffle(a){ const b=[...a]; for(let i=b.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [b[i],b[j]]=[b[j],b[i]];} return b; }

function Button({children,className="",...props}){
  return (
    <button
      className={`px-6 py-5 rounded-full text-white text-lg font-semibold
                  bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-cyan-400
                  hover:from-indigo-500 hover:via-fuchsia-400 hover:to-cyan-300
                  shadow-glow transition-all duration-150 hover:scale-[1.015] active:scale-[0.99] ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

function categoryFor(domain, t){
  if (symptomDomains.has(domain)){
    if (t < 45) return {label:"None–Mild", color:"bg-emerald-600"};
    if (t <= 55) return {label:"Average", color:"bg-sky-600"};
    if (t <= 65) return {label:"Moderate", color:"bg-amber-600"};
    return {label:"Severe", color:"bg-rose-600"};
  } else {
    if (t >= 60) return {label:"Above Average", color:"bg-emerald-600"};
    if (t >= 55) return {label:"Slightly Above", color:"bg-sky-600"};
    if (t >= 45) return {label:"Average", color:"bg-indigo-600"};
    if (t >= 35) return {label:"Mild Limitation", color:"bg-amber-600"};
    return {label:"Moderate–Severe Limitation", color:"bg-rose-600"};
  }
}
function interpret(domain,t){
  const base="PROMIS T-score (mean 50, SD 10).";
  const dir=symptomDomains.has(domain)?"Higher scores indicate MORE of the symptom/problem.":"Higher scores indicate BETTER function/ability.";
  let band=t<40?"Well below average (≤1 SD)":t<45?"Slightly below average":t<=55?"Average range":t<=60?"Slightly above average":"Well above average (≥1 SD)";
  let meaning;
  if (symptomDomains.has(domain)) meaning=t<45?"fewer/less severe symptoms than most people":t<=55?"symptom levels similar to most people":"more/more severe symptoms than most people";
  else meaning=t<45?"lower function/participation than most people":t<=55?"function/participation similar to most people":"better function/greater participation than most people";
  return `${band}. ${base} ${dir} For ${domain.toLowerCase()}, this suggests ${meaning}.`;
}
function loadTrends(){ try{ return (function(){try{return JSON.parse(localStorage.getItem("promis_trends")||"{}")}catch(e){return {}}})(); }catch{ return {}; } }
function saveTrends(data){ localStorage.setItem("promis_trends", JSON.stringify(data)); }

export default function App(){
  // Adaptive test parameters
  const minItems = 4;
  const maxItems = 7;
  const targetSE = 3.0; // stop when SE <= 3.0 after minItems

  // Mean / SD overlays (red)
  const meanLines = {
    id: "meanLines",
    afterDatasetsDraw(chart){
      const { ctx, chartArea, scales } = chart;
      if (!chartArea) return;
      const { left, right } = chartArea;
      const y = scales?.y || Object.values(scales||{}).find(s => s?.axis === "y");
      if(!y) return;
      const guides = [
        { v:50, dash:[],    w:2,   c:"#d00" },
        { v:40, dash:[6,6], w:1.5, c:"#d00" },
        { v:60, dash:[6,6], w:1.5, c:"#d00" }
      ];
      guides.forEach(({v,dash,w,c})=>{
        const yPos = y.getPixelForValue(v);
        ctx.save(); ctx.beginPath(); ctx.setLineDash(dash);
        ctx.lineWidth = w; ctx.strokeStyle = c;
        ctx.moveTo(left, yPos); ctx.lineTo(right, yPos); ctx.stroke(); ctx.restore();
      });
    }
  };

  const barOptions = {
  responsive:true,
  maintainAspectRatio:false,
  scales:{
    y:{ suggestedMin:20, suggestedMax:80, title:{display:true, text:"T-score"}, grid:{ drawBorder:false } },
    x:{ grid:{ display:false }, ticks:{ autoSkip:false, maxRotation:0, minRotation:0 } }
  },
  plugins:{ legend:{ display:false }, tooltip:{ enabled:true } }
};

  const [domainIndex,setDomainIndex]=useState(0);
  const [items,setItems]=useState([]);
  const [i,setI]=useState(0);
  const [answers,setAnswers]=useState([]);
  const [finals,setFinals]=useState([]);
  const [summary,setSummary]=useState(false);
  const [autoRedirect, setAutoRedirect] = useState(false);
  const [summaryTab, setSummaryTab] = useState("export");
  const [countdown, setCountdown] = useState(6);

  const domain=domains[domainIndex];

  // Progress ring values (only visual progress; no labels)
  const ringSize = 120;
  const ringStroke = 10;
  const ringRadius = (ringSize - ringStroke) / 2;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringPct = Math.min(100, Math.round((answers.length / maxItems) * 100));
  const ringOffset = ringCirc * (1 - ringPct / 100);

  useEffect(()=>{ setItems(shuffle(itemBanks[domain])); setI(0); setAnswers([]); },[domainIndex]);

  function next(val){
    const newAns = [...answers, val];
    setAnswers(newAns);

    // Estimate current T-score and SE (heuristic)
    const t = tFromResponses(newAns);
    const se = Math.max(1.2, 6 - newAns.length); // decreases with more items

    // Stop if sufficient precision after minimum items, or at max items
    if ((newAns.length >= minItems && se <= targetSE) || newAns.length >= maxItems) {
      const entry = { domain, tScore: t, se: Math.round(se * 10) / 10, ts: Date.now() };
      setFinals(prev => [...prev, entry]);
      if (domainIndex < domains.length - 1) {
        setDomainIndex(d => d + 1);
      } else {
        setSummary(true);
      }
      return;
    }

    // Otherwise, move to the next question
    setI(x => x + 1);
  }

  // Auto-redirect countdown when enabled
  useEffect(()=>{
    if(summary && autoRedirect){
      const id=setTimeout(()=> { window.location.href="https://texasspineandscoliosis.com/"; }, 6000);
      return ()=> clearTimeout(id);
    }
  },[summary, autoRedirect]);

  // Save trends when summary shows
  useEffect(()=>{
    if(!summary || finals.length===0) return;
    const trends=loadTrends();
    const date=new Date().toISOString().slice(0,10);
    finals.forEach(f=>{
      trends[f.domain]=trends[f.domain]||[];
      trends[f.domain].push({ date, tScore:f.tScore });
    });
    saveTrends(trends);
  },[summary]);

  if(summary){
    const barData = {
      labels: finals.map(f=>f.domain),
      datasets: [{ label: "T-score", data: finals.map(f=>f.tScore) }]
    };
    const trends = loadTrends();

    const longLabel = "Ability to Participate in Social Roles";
    const lineOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: {
            sort: (a, b) => {
              const an = a.text, bn = b.text;
              if (an === longLabel && bn !== longLabel) return 1;
              if (bn === longLabel && an !== longLabel) return -1;
              return an.localeCompare(bn);
            },
          },
        },
      },
      elements: { line: { tension: 0.15, borderWidth: 2 } }
    };
    const lineData = {
      labels: (trends[domains[0]]||[]).map(p=>p.date),
      datasets: domains.map((d)=> ({
        label: d,
        data: (trends[d]||[]).map(p=>p.tScore),
        borderWidth: 2,
        fill: false,
        tension: 0.15
      }))
    };

    return (
      <div className="min-h-screen bg-cover bg-center flex items-center justify-center" style={{backgroundImage:"url('/clinic.jpg')",backgroundRepeat:"no-repeat"}}>
        <div className="bg-black/60 backdrop-blur-sm p-10 rounded-3xl shadow-2xl w-full max-w-6xl text-white">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div>
              <div className="text-2xl sm:text-3xl font-bold">PROMIS Assessment Results</div>
              <div className="text-sm text-gray-200">Texas Spine and Scoliosis, Austin TX</div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-200">Completed on {new Date().toLocaleDateString()}</div>
              <div className="bg-white rounded-md p-2">
                <QRCode value={JSON.stringify(finals)} size={64} />
              </div>
            </div>
          </div>

          {/* Results table */}
          <div className="bg-white rounded-2xl p-6 text-black mb-8 overflow-x-auto">
            <h3 className="text-xl font-semibold mb-4">Scores by Domain</h3>
            <table className="min-w-full text-sm">
              <thead className="text-left text-gray-600">
                <tr>
                  <th className="py-2 pr-3">Domain</th>
                  <th className="py-2 pr-3">T-score</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Interpretation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {finals.map((e)=>{
                  const cat=categoryFor(e.domain,e.tScore);
                  return (
                    <tr key={e.domain}>
                      <td className="py-4 font-medium whitespace-nowrap">{e.domain}</td>
                      <td className="py-4">{e.tScore}</td>
                      <td className="py-4">
                        <span className={`px-3 py-1 rounded-full text-white ${cat.color}`}>{cat.label}</span>
                      </td>
                      <td className="py-4 opacity-90">{interpret(e.domain,e.tScore)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bar chart */}
          <div className="bg-white rounded-2xl p-6 text-black mb-8">
            <h3 className="text-xl font-semibold mb-2">T-scores</h3>
            <div className="text-xs text-gray-600 mb-4">Red lines mark mean (50) and ±1 SD (40, 60).</div>
            <div style={{height:"320px"}}>
              <Bar data={barData} options={barOptions} plugins={[meanLines]} />
            </div>
          </div>

          {/* Trends */}
          <div className="bg-white rounded-2xl p-6 text-black mb-8">
            <h3 className="text-xl font-semibold mb-4">Trends over time (this device)</h3>
            <div className="text-sm text-gray-600 mb-4">As you complete future surveys, scores will chart here.</div>
            <div style={{height:"360px"}}><Line data={lineData} options={lineOptions} /></div>
          </div>

          
          {/* Actions (Tabs) */}
          <div className="bg-white/10 rounded-2xl p-4 mb-4">
            <div className="flex gap-2 mb-4">
              <button className={`px-4 py-2 rounded-full text-sm font-medium ${summaryTab==="export" ? "bg-white text-black" : "bg-white/10 text-white"}`} onClick={()=> setSummaryTab("export")}>Export / PDF</button>
              <button className={`px-4 py-2 rounded-full text-sm font-medium ${summaryTab==="auto" ? "bg-white text-black" : "bg-white/10 text-white"}`} onClick={()=> setSummaryTab("auto")}>Auto Redirect (6s)</button>
            </div>
            {summaryTab==="export" && (
              <div className="flex flex-wrap gap-3">
                <Button onClick={()=> window.print()}>Print</Button>
                <Button onClick={()=>{
                  const subject = encodeURIComponent("PROMIS Results");
                  const body = encodeURIComponent(finals.map(e=>{
                    const cat=categoryFor(e.domain,e.tScore).label;
                    return `${e.domain}: T-score ${e.tScore} (${cat}) - ${interpret(e.domain,e.tScore)}`;
                  }).join("\n"));
                  window.location.href = `mailto:?subject=${subject}&body=${body}`;
                }}>Email Results</Button>
                <Button onClick={()=>{
                  const doc=new jsPDF();
                  doc.setFontSize(18); doc.text("Texas Spine and Scoliosis, Austin TX",20,20);
                  doc.setFontSize(14); doc.text("PROMIS Assessment Results",20,30);
                  finals.forEach((e,i)=>{
                    const y=45+i*24; const cat=categoryFor(e.domain,e.tScore).label;
                    doc.setFontSize(12); doc.text(`${e.domain}: T-score ${e.tScore} (${cat})`,20,y);
                    doc.setFontSize(10); doc.text(interpret(e.domain,e.tScore).slice(0,110),20,y+8);
                  });
                  doc.save("promis_results.pdf");
                }}>Export PDF</Button>
              </div>
            )}
            {summaryTab==="auto" && (
              <div className="flex items-center gap-3">
                <Button onClick={()=> setAutoRedirect(true)}>Enable Auto-Redirect</Button>
                <Button onClick={()=> setAutoRedirect(false)} className="bg-white/10">Cancel</Button>
                {autoRedirect && <span className="text-sm opacity-80">Redirecting in {countdown}s…</span>}
              </div>
            )}
          </div>

          {/* Finish */}
          <div className="flex flex-wrap gap-3 justify-center mt-2">
            <Button onClick={()=>{ window.location.href="https://texasspineandscoliosis.com/"; }}>Submit & Finish</Button>
          </div>

          {/* Thank you note */}
          <div className="text-center text-indigo-100 mt-6 text-lg">Thank you for taking the survey</div>

        </div>
      </div>
    );
  }

  // Render question view (title + clinic inside panel; domain names hidden)
  return (
    <div className="min-h-screen bg-cover bg-center flex items-center justify-center" style={{backgroundImage:"url('/clinic.jpg')",backgroundRepeat:"no-repeat"}}>
      <div className="bg-black/60 backdrop-blur-sm p-10 rounded-3xl shadow-2xl w-full max-w-6xl">
        {/* Survey title block (moved away from top logo) */}
        <div className="text-center mb-6">
          <div className="text-2xl sm:text-3xl font-bold text-white">PROMIS Health Survey (CAT)</div>
          <div className="text-sm sm:text-base text-indigo-100">Texas Spine and Scoliosis, Austin TX</div>
        </div>

        {/* Progress circle only */}
        <div className="flex justify-center mb-6">
          <svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
            <circle cx={ringSize/2} cy={ringSize/2} r={ringRadius} stroke="rgba(255,255,255,0.2)" strokeWidth={ringStroke} fill="none" />
            <circle cx={ringSize/2} cy={ringSize/2} r={ringRadius} stroke="url(#grad1)" strokeWidth={ringStroke} fill="none"
              strokeDasharray={ringCirc} strokeDashoffset={ringOffset} strokeLinecap="round"
              transform={`rotate(-90 ${ringSize/2} ${ringSize/2})`} />
            <defs>
              <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#6366F1" />
                <stop offset="50%" stopColor="#D946EF" />
                <stop offset="100%" stopColor="#06B6D4" />
              </linearGradient>
            </defs>
            <text x="50%" y="50%" dominantBaseline="middle" textAnchor="middle" fontSize="18" fill="#fff">{ringPct}%</text>
          </svg>
        </div>

        {/* Question Card */}
        <div className="bg-white text-gray-900 rounded-3xl p-8 sm:p-10 text-center shadow-xl">
          <div className="text-2xl sm:text-3xl font-semibold leading-snug mb-8">{items[i]}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {responseOptions.map((label, idx)=> (
              <Button key={label} onClick={()=> next(idx+1)} className="py-6 w-full text-xl">{label}</Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}