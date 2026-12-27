process.env.PORT="0";process.env.TABLES_FILE=""; const E:any=await import("../game.ts");
const S=["S","H","C","D"],N=+(process.argv[2]??4000);
// regression: seat 1 hand features vs team points, trump = seat1's best suit
function solve(X:number[][],y:number[]){const k=X[0].length,A=Array.from({length:k},(_,i)=>[...Array.from({length:k},(_,j)=>X.reduce((t,r)=>t+r[i]*r[j],0)),X.reduce((t,r,q)=>t+r[i]*y[q],0)]);for(let i=0;i<k;i++){for(let j=0;j<k;j++)if(j!==i){const f=A[j][i]/A[i][i];for(let q=i;q<=k;q++)A[j][q]-=f*A[i][q]}}return A.map((r,i)=>+(r[k]/r[i]).toFixed(2))}
if(process.argv[3]==="fit")for(const nt of[false,true]){const X=[],y=[];for(let q=0;q<N;q++){const g=E.newGame(0);const h=g.hands[1];const s=nt?"NT":S[q%4];
const c=(r:string,t:boolean)=>h.filter((x:any)=>x.r===r&&(x.s===s)===t).length;
X.push(nt?[1,c("J",false),c("9",false)]:[1,h.filter((x:any)=>x.s===s).length,c("J",true),c("9",true),c("J",false),c("9",false)]);
g.high={n:28,suit:s,seat:1};g.phase="play";run(g);y.push(g.got[1])}console.log(nt?"NT":"suit",solve(X,y))}
function run(g:any){let k=0;while(g.phase!=="done"&&g.phase!=="over"){if(++k>500)throw"stuck";if(g.phase==="trick"){E.endTrick(g);continue}const v=E.view(g,g.turn);const e=E.act(g,g.turn,E.botMove(v,+(process.argv[4]??0)));if(e)throw e}}
const b:any={};let made=0,dbl=0,dm=0;for(let q=0;q<N;q++){const g=E.newGame(q%6);run(g);const side=g.high.seat%2;/* a hand ends as soon as the bid is made or out of reach */if((g.result.made?g.got[side]<g.high.n:g.got[1-side]<=56-g.high.n)||g.got[0]+g.got[1]>56||g.tables[g.result.win]!==g.result.paid||g.tables[1-g.result.win]!==0)throw"count";b[g.high.n]??=[0,0];b[g.high.n][g.result.made?0:1]++;made+=g.result.made;if(g.mult>1){dbl++;dm+=+!g.result.made}}
console.log("made",made/N,"doubled",dbl,"doubles right",dm,JSON.stringify(b));
let hands=0;for(let q=0;q<200;q++){let g=E.newGame(0);run(g);hands++;while(g.phase!=="over"){g=E.newGame((g.dealer+1)%6,g.tables);run(g);hands++}}console.log("hands/match",hands/200);process.exit()
