// SITE-016 rev36 + 06-546-60 A2/A5/B16. Only the <=10m presentation band.
// Native GLBs, ramp grades and mapped far context are never edited.
const VERSION='20261104-nf9';
const completed=new WeakMap();
const clipped=new WeakMap();
const tileMaterials=new Map();
let payload;
let paverPayload;
const hash=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);};

function paverMaterial(THREE,privateSide){
 if(tileMaterials.has(privateSide))return tileMaterials.get(privateSide);
 const size=1024,period=1.2,unitX=privateSide?.30:.20,unitY=privateSide?.30:.10;
 const color=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4),rough=new Uint8Array(size*size*4);
 const sample=(u,v)=>{const row=Math.floor(v/unitY),x=u+(row%2)*unitX*.5,col=Math.floor(x/unitX),dx=x/unitX-col,dy=v/unitY-row;return {row,col,edge:Math.min(dx*unitX,(1-dx)*unitX,dy*unitY,(1-dy)*unitY)};};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size*period,v=y/size*period,s=sample(u,v),joint=s.edge<.0018,grain=hash(x,y)-.5,variation=(hash(s.col,s.row)-.5)*.045;
  const base=privateSide?[.57,.57,.55]:[.53,.525,.49],k=(y*size+x)*4;
  for(let c=0;c<3;c++)color[k+c]=Math.round(255*(joint?.37:base[c]+variation+grain*.022));color[k+3]=255;
  // Millimetre-scale edge bevel; no dark painted relief on the tile faces.
  const h=(a,b)=>Math.min(.0014,sample(a,b).edge*.55),eps=period/size;
  const nx=(h(u-eps,v)-h(u+eps,v))/(eps*2),ny=(h(u,v-eps)-h(u,v+eps))/(eps*2),l=Math.hypot(nx,ny,1);
  normal.set([128+Math.round(nx/l*127),128+Math.round(ny/l*127),128+Math.round(127/l),255],k);
  const r=joint?244:216+Math.round(grain*12);rough.set([r,r,r,255],k);
 }
 const texture=(data,srgb=false)=>{const t=new THREE.DataTexture(data,size,size);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1/period,1/period);t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;};
 const m=new THREE.MeshStandardMaterial({color:0xffffff,map:texture(color,true),normalMap:texture(normal),normalScale:new THREE.Vector2(.42,.42),roughnessMap:texture(rough),roughness:1,metalness:0});
 m.name=privateSide?'NF9 | A2 grey201 30cm staggered units':'NF9 | A5 municipal 10x20cm units';
 m.polygonOffset=true;m.polygonOffsetFactor=-1;m.polygonOffsetUnits=-1;m.userData.nearfieldFinish=VERSION;tileMaterials.set(privateSide,m);return m;
}

export async function applyNearfieldRefinement(root,THREE){
 if(completed.has(root))return completed.get(root);
 payload??=Promise.all([
  fetch(new URL('./assets/models/context/nearfield-refinement.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Nearfield source data unavailable');return r.json();}),
  fetch(new URL('./assets/models/context/nearfield-refinement.bin',import.meta.url)).then(r=>{if(!r.ok)throw Error('Nearfield geometry unavailable');return r.arrayBuffer();})
 ]).catch(e=>{payload=null;throw e;});
 const [data,buffer]=await payload;
 if(data.schema!=='heller-nearfield-refinement-v1')throw Error('Invalid nearfield data');
 const materials={publicPaver:paverMaterial(THREE,false),privatePaver:paverMaterial(THREE,true),
  foliage:new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.93,side:THREE.DoubleSide}),
  granite:new THREE.MeshStandardMaterial({color:0x828480,vertexColors:true,roughness:.82}),
  soil:new THREE.MeshStandardMaterial({color:0x403629,roughness:1})};
 materials.foliage.name='NF9 | fine low foliage';materials.granite.name='NF9 | B16 granite';materials.soil.name='NF9 | B16 soil';
 const group=new THREE.Group();group.name='NF9 | source registered nearfield';
 const stats={version:VERSION,removedShrubs:0,addedMeshes:0,addedTrees:0,triangles:0,sourceAssetsModified:false,maximumDistanceMetres:10};
 for(const row of data.meshes){
  const q=new Uint16Array(buffer,row.positionOffset,row.vertexCount*3),p=new Float32Array(q.length);
  for(let i=0;i<p.length;i++)p[i]=row.origin[i%3]+q[i]*row.scale[i%3];
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(p,3));
  if(row.colorOffset!==undefined)geometry.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(buffer,row.colorOffset,q.length),3,true));
  if(row.role==='publicPaver'||row.role==='privatePaver'){
   const uv=new Float32Array(row.vertexCount*2);for(let i=0;i<row.vertexCount;i++){uv[i*2]=p[i*3];uv[i*2+1]=-p[i*3+2];}geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  }
  geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,materials[row.role]);mesh.name=row.name;mesh.castShadow=!/Paver/.test(row.role);mesh.receiveShadow=true;
  mesh.userData.nearfieldRefinement={version:VERSION,role:row.role,source:'SITE-016 rev36 / 06-546-60'};group.add(mesh);stats.addedMeshes++;stats.triangles+=row.vertexCount/3;
 }
 const tree=root.getObjectByName('SOURCE_TREE_0_|_CC0_detailed_planting')||root.getObjectByName('SOURCE TREE 0 | CC0 detailed planting');
 if(!tree)throw Error('Registered tree reference not found');
 for(const pit of data.pits.filter(p=>p.newTree)){
  const clone=tree.clone(true);clone.name='NF9 | source planned tree B16';clone.position.set(pit.xy[0],pit.base+pit.height-.075,-pit.xy[1]);clone.rotation.y+=.8;clone.userData.nearfieldRefinement={version:VERSION,role:'plannedTree'};group.add(clone);stats.addedTrees++;
 }
 // Apply removals only after every source and material was prepared.
 const remove=new Set(data.removedNodes.map(n=>n.replace(/ /g,'_'))),objects=[];
 root.traverse(o=>{if(remove.has(o.name.replace(/ /g,'_')))objects.push(o);});
 if(objects.length!==data.removedNodes.length)throw Error('Nearfield shrub source count changed');
 for(const o of objects){o.removeFromParent();stats.removedShrubs++;}
 root.add(group);root.updateMatrixWorld(true);root.userData.nearfieldRefinement=stats;completed.set(root,stats);return stats;
}

export async function clipLegacyRampPavers(root,THREE){
 if(clipped.has(root))return clipped.get(root);
 paverPayload??=fetch(new URL('./assets/models/context/ramp-paver-clips.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Ramp contact correction unavailable');return r.json();}).catch(e=>{paverPayload=null;throw e;});
 const data=await paverPayload,prepared=[];
 for(const row of data.rows){
  const object=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(row.name));
  if(!object?.isMesh)throw Error('Legacy ramp paver not found: '+row.name);
  const geometry=new THREE.BufferGeometry();
  for(const [key,values] of Object.entries(row.attributes)){
   const mapping={POSITION:['position',3],NORMAL:['normal',3],TEXCOORD_0:['uv',2],TEXCOORD_1:['uv1',2],COLOR_0:['color',4]},pair=mapping[key];
   if(!pair)throw Error('Unexpected paver attribute '+key);
   geometry.setAttribute(pair[0],new THREE.Float32BufferAttribute(values,pair[1]));
  }
  if(!geometry.attributes.position)geometry.setAttribute('position',new THREE.Float32BufferAttribute([],3));
  geometry.computeBoundingBox();geometry.computeBoundingSphere();prepared.push({object,geometry});
 }
 for(const {object,geometry} of prepared){object.geometry=geometry;object.userData.nearfieldRampClip={version:VERSION,sourceGeometryPreservedOnDisk:true};}
 // The retained source forecourt tiles use the same A2 finish as the adjacent
 // registered overlay. Positions, normals and indices of uncut tiles stay exact.
 root.updateMatrixWorld(true);const v=new THREE.Vector3();let finished=0;
 for(const name of data.finishNames){
  const object=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));if(!object?.isMesh)throw Error('Source paving finish not found');
  const g=object.geometry.clone(),p=g.attributes.position,uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(object.matrixWorld);uv[i*2]=v.x;uv[i*2+1]=-v.z;}
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));object.geometry=g;object.material=paverMaterial(THREE,true);finished++;
 }
 const stats={version:VERSION,clippedPavers:prepared.length,finishedPavers:finished,rampSurfaceChanged:false};root.userData.nearfieldRampClip=stats;clipped.set(root,stats);return stats;
}
