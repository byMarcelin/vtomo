const test=require('node:test'),assert=require('node:assert/strict');
const {drawCoordinateGrid}=require('./load-renderer-module.cjs')('screenshot-grid.js');
test('coordinate labels identify each dot in original image pixels and remain inside the screenshot',()=>{
  const dots=[],labels=[],ctx={save(){},restore(){},beginPath(){},arc(x,y){dots.push({x,y});},fill(){},strokeText(){},fillText(text,x,y){labels.push({text,x,y});},measureText:text=>({width:text.length*7})};
  const grid=drawCoordinateGrid(ctx,1600,900);
  assert.equal(grid.spacing,160);assert.ok(dots.length>30&&dots.length<100);assert.equal(labels.length,dots.length);
  for(let i=0;i<dots.length;i++){assert.equal(labels[i].text,`${dots[i].x},${dots[i].y}`);assert.ok(dots[i].x<1600&&dots[i].y<900);assert.ok(labels[i].x>=0&&labels[i].y<900);}
  assert.deepEqual(grid.marks,dots);
});
