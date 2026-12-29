// Small deterministic material swatches are baked once per arena; actors and
// effects never create full-world textures at runtime. All artwork is original.
export const ARENA_MATERIALS = {
  "nightfall-overgrowth": { floor:["#334138","#303e35","#344237","#314036"], wall:["#687568","#46584c","#293c33"], cap:"#90a28b", detail:"#8caa75", type:"moss", crate:"#7c7850" },
  "nightfall-broken-circuit": { floor:["#38434c","#303b44","#343f48","#2f3841"], wall:["#738695","#465b69","#283844"], cap:"#95a9b3", detail:"#b1b9b6", type:"metal", crate:"#61717b" },
  "nightfall-hollow-grounds": { floor:["#383941","#303238","#36383c","#363b3c"], wall:["#818087","#535761","#323940"], cap:"#a1a2a5", detail:"#afb2ad", type:"stone", crate:"#6c7275" },
  "nightfall-mothers-dwelling": { floor:["#45382e","#42362c","#473a30","#42372d"], wall:["#8e7866","#665548","#3b3028"], cap:"#ae967d", detail:"#bd9e75", type:"wood", crate:"#936b42" },
};
const TAU=Math.PI*2;
export function materialHash(x,y,n=0){
  let h=Math.imul(x+17,73856093)^Math.imul(y+31,19349663)^Math.imul(n+3,83492791);
  // Avalanche the low bits, so selecting one of eight swatches does not form a grid pattern.
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
}
const rng = seed => { let v=seed>>>0||1; return ()=>{v^=v<<13;v^=v>>>17;v^=v<<5;return(v>>>0)/4294967296;}; };
function ellipse(g,x,y,rx,ry,color,angle=0){g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,angle,0,TAU);g.fill();}
function line(g,points,color,width=1){g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(...points[0]);for(const p of points.slice(1))g.lineTo(...p);g.stroke();}
function leaf(g,x,y,angle,size,color){g.save();g.translate(x,y);g.rotate(angle);ellipse(g,0,0,size,size*.48,color);line(g,[[-size*.8,0],[size*.8,0]],"rgba(22,32,20,.30)",.5);g.restore();}

function floorSwatch(g,m,i){
  const r=rng(1009+i*191+materialHash(m.type.length,11));
  g.fillStyle=m.floor[i%4];g.fillRect(0,0,32,32);
  if(m.type==="moss"){
    // Broken-up loam, soft moss patches, roots, scattered fallen leaves.
    for(let n=0;n<9;n++){
      const x=r()*32,y=r()*32;
      ellipse(g,x,y,3+r()*8,2+r()*4,n%2?"rgba(102,117,67,.15)":"rgba(17,35,26,.28)",r()*TAU);
    }
    for(let n=0;n<12;n++){
      const x=r()*32,y=r()*32;
      leaf(g,x,y,r()*TAU,1.1+r()*2.3,n%3===0?"rgba(166,126,69,.39)":"rgba(124,150,91,.35)");
    }
    if(i%3===0)line(g,[[1,22],[7,18],[13,20],[18,16],[25,17],[32,13]],"rgba(34,30,24,.30)",1.5);
    if(i%2===0)for(let n=0;n<4;n++){
      const x=r()*32,y=r()*32;
      line(g,[[x,y],[x-1,y-3],[x+1,y-5]],"rgba(138,165,91,.33)",.8);
    }
  }else if(m.type==="metal"){
    // Brushed steel, alternating lap seams, drainage slots and oxidized edges.
    const grad=g.createLinearGradient(0,0,32,32);
    grad.addColorStop(0,"rgba(200,217,220,.085)");grad.addColorStop(.55,"rgba(5,12,20,.02)");grad.addColorStop(1,"rgba(2,9,16,.20)");
    g.fillStyle=grad;g.fillRect(0,0,32,32);
    line(g,[[0,.5],[32,.5]],"rgba(193,207,211,.16)");
    line(g,[[0,31.5],[32,31.5]],"rgba(8,15,24,.48)");
    if(i%2===0){
      line(g,[[.5,0],[.5,32]],"rgba(4,9,15,.37)");
      for(const y of [3,28])ellipse(g,3,y,1.1,1.1,"#89939a");
    }
    for(let n=0;n<12;n++){const x=r()*32,y=r()*32;line(g,[[x,y],[x+2+r()*10,y+.4]],"rgba(170,193,200,.10)",.65);}
    if(i%5===0){for(let n=0;n<5;n++){g.fillStyle="rgba(15,22,28,.46)";g.fillRect(9+n*3,12,1.5,8);}}
    if(i%3===0)for(let n=0;n<6;n++)ellipse(g,2+r()*5,2+r()*28,1+r()*2,1+r()*2,"rgba(148,86,49,.19)");
  } else if(m.type==="stone"){
    // Fractured flagstones and tiny edge chips. Non-square joints avoid checkerboard noise.
    const split=10+i%5*3, seam=14+(i%3)*4;
    line(g,[[0,seam],[12,seam-1],[32,seam+1]],"rgba(10,16,20,.35)",1.4);
    line(g,[[split,0],[split+1,seam]],"rgba(9,15,19,.32)",1.2);
    line(g,[[32-split,seam],[31-split,32]],"rgba(9,15,19,.32)",1.2);
    line(g,[[0,seam-1.4],[12,seam-2.4],[32,seam-.4]],"rgba(181,185,185,.09)",.8);
    if(i%3===1)line(g,[[4,4],[10,9],[7,14],[10,18]],"rgba(8,11,16,.28)",.8);
    for(let n=0;n<10;n++)ellipse(g,r()*32,r()*32,.75+r()*1.8,.5+r(),"rgba(176,181,179,.13)",r()*TAU);
  }else{
    // Layered cabin floor boards, staggered nail heads, fine grain and knots.
    for(let n=0;n<4;n++){
      const y=n*8;
      g.fillStyle=n%2?"rgba(9,10,13,.13)":"rgba(186,146,98,.05)";g.fillRect(0,y,32,8);
      line(g,[[0,y+.5],[32,y+.5]],"rgba(15,12,10,.50)",1);
      line(g,[[0,y+1.7],[32,y+1.7]],"rgba(205,167,125,.10)",.7);
      const end=(n*13+i*7)%28+2;
      line(g,[[end,y+1],[end,y+8]],"rgba(17,12,8,.31)",.9);
      for(let j=0;j<3;j++){const x=r()*32,yy=y+2.5+r()*4;line(g,[[x,yy],[x+3+r()*12,yy+r()*.8]],"rgba(213,173,127,.13)",.5);}
      if(n%2===i%2)ellipse(g,end+2,y+4,.65,.65,"rgba(11,11,15,.60)");
    }
    if(i%3===0){ellipse(g,12+i,19,3,1.4,"rgba(29,20,17,.32)");ellipse(g,12+i,19,1.6,.6,"rgba(15,12,12,.35)");}
  }
  // Seeded grit remains low contrast and reinforces the material rather than its tile boundary.
  for(let n=0;n<25;n++){g.fillStyle=n%2?"rgba(240,237,217,.055)":"rgba(7,11,12,.10)";g.fillRect(r()*32,r()*32,.6+r()*1.5,.6+r()*.7);}
}

function wallSwatch(g,m,i){
  const r=rng(1889+i*317), grad=g.createLinearGradient(0,0,32,32);
  grad.addColorStop(0,m.wall[0]);grad.addColorStop(.55,m.wall[1]);grad.addColorStop(1,m.wall[2]);
  g.fillStyle=m.wall[2];g.fillRect(0,0,32,32);
  g.fillStyle=grad;g.fillRect(1,1,30,30);
  if(m.type==="wood"){
    for(let row=0;row<4;row++){
      const y=2+row*7.3;
      g.fillStyle=row%2?"rgba(16,10,8,.17)":"rgba(255,221,176,.06)";g.fillRect(2,y,28,7);
      line(g,[[2,y+6.8],[30,y+6.8]],"rgba(14,10,9,.62)",1.2);
      line(g,[[3,y+1],[29,y+1]],"rgba(242,215,181,.18)",.8);
      for(let j=0;j<3;j++){const x=3+r()*22,yy=y+2+r()*3;line(g,[[x,yy],[x+5+r()*4,yy+.3]],"rgba(239,216,181,.16)",.65);}
      if(row%2===i%2)ellipse(g,4+r()*23,y+3.5,1.5,.7,"rgba(27,15,11,.45)");
    }
  }else if(m.type==="metal"){
    g.fillStyle="rgba(10,20,28,.36)";g.fillRect(3,3,26,26);
    g.fillStyle=grad;g.fillRect(5,5,22,22);
    g.strokeStyle="rgba(201,219,225,.20)";g.lineWidth=1;g.strokeRect(5.5,5.5,21,21);
    for(const x of [4,28])for(const y of [4,28]){
      ellipse(g,x,y,1.8,1.8,"#25343e");ellipse(g,x-.4,y-.4,1,1,m.cap);
    }
    for(let n=0;n<4;n++){g.fillStyle="rgba(12,22,29,.32)";g.fillRect(9,9+n*4,14,1.9);}
    if(i%3===0){g.fillStyle="rgba(183,119,62,.25)";g.fillRect(5,24,22,3);}
  }else{
    const h=9.3;
    for(let row=0;row<3;row++){
      const y=2+row*h;line(g,[[1,y+h],[31,y+h]],"rgba(10,18,21,.55)",1.3);
      line(g,[[2,y+1],[30,y+1]],"rgba(232,236,226,.16)",.8);
      const seam=(row%2?10:18)+(i%3-1)*2;
      line(g,[[seam,y],[seam,y+h]],"rgba(12,18,23,.47)",1.2);
      if(row===i%3)line(g,[[4,y+3],[8,y+5],[6,y+8]],"rgba(14,20,21,.23)",.7);
    }
    if(m.type==="moss")for(let n=0;n<11;n++){
      const x=2+r()*28,y=22+r()*8;leaf(g,x,y,r()*TAU,1+r()*3,"rgba(113,152,82,.37)");
    }
  }
  for(let n=0;n<18;n++){g.fillStyle=n%2?"rgba(220,230,220,.08)":"rgba(8,12,14,.11)";g.fillRect(2+r()*27,2+r()*27,1+r()*1.2,1);}
  line(g,[[1,31],[31,31],[31,1]],"rgba(3,10,17,.44)",1.2);
}

function crateSwatch(g,m,i){
  g.fillStyle="rgba(0,0,0,.24)";g.fillRect(2,5,29,27);
  g.fillStyle="#1a2023";g.fillRect(2,2,28,28);
  const grad=g.createLinearGradient(3,3,29,29);
  grad.addColorStop(0,m.crate);grad.addColorStop(1,m.wall[2]);
  g.fillStyle=grad;g.fillRect(4,4,24,24);
  if(m.type==="metal"){
    for(const x of [7,16,25])line(g,[[x,5],[x,27]],"rgba(8,18,25,.37)",1.3);
    for(const y of [7,25]){g.fillStyle="#87939b";g.fillRect(5,y-1,22,2);}
    if(i%2===0){g.fillStyle="#c3a16f";g.fillRect(10,12,12,7);g.fillStyle="#333b43";g.fillRect(12,14,8,1);g.fillRect(12,16,5,1);}
  }else{
    for(let y=8;y<28;y+=6)line(g,[[5,y],[27,y]],"rgba(24,15,9,.47)",1.2);
    line(g,[[5,5],[27,27]],"rgba(39,29,22,.70)",3.1);
    line(g,[[6,5],[27,26]],"rgba(213,177,129,.25)",1);
  }
  for(const x of [5,25])for(const y of [5,25])ellipse(g,x,y,1.2,1.2,"#c8bca4");
  g.strokeStyle="rgba(230,225,204,.25)";g.lineWidth=1;g.strokeRect(3.5,3.5,25,25);
}

// Eight variants are enough to break repetition while keeping initialization and cache size tiny.
export function buildMaterialAtlas(makeCanvas,material){
  const result={floor:[],wall:[],crate:[]};
  for(let i=0;i<8;i++){
    for(const [kind,paint] of [["floor",floorSwatch],["wall",wallSwatch],["crate",crateSwatch]]){
      const canvas=makeCanvas(32,32);paint(canvas.getContext("2d"),material,i);result[kind].push(canvas);
    }
  }
  return result;
}
