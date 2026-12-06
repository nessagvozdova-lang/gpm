import test from 'node:test';
import assert from 'node:assert/strict';
import { productPromotionSchema } from '../src/lib/product-promotion';
import { catalogEditorSchema, productSaveSchema } from '../src/lib/validation';
test('sale requires a lower positive new price and bounded integer prices',()=>{
 assert.ok(productPromotionSchema.safeParse({badge:'sale',price:35000,comparePrice:50000}).success);
 for(const data of [{badge:'sale',price:35000},{badge:'sale',price:35000,comparePrice:35000},{badge:'sale',price:35000,comparePrice:30000},{badge:'sale',price:0,comparePrice:50000},{badge:'sale',price:35.5,comparePrice:50000},{badge:'sale',price:35000,comparePrice:10000001},{badge:'fake',price:35000}])assert.equal(productPromotionSchema.safeParse(data).success,false,JSON.stringify(data));
});
test('badges are opt-in and separate from merchandising',()=>{
 assert.equal(productPromotionSchema.parse({price:50000}).badge,undefined);
 for(const badge of [null,'new','bestseller','top'])assert.ok(productPromotionSchema.safeParse({badge,price:50000,comparePrice:null}).success);
});
test('editor and legacy save endpoints reject invalid discounts',()=>{
 const p={name:'Test product',slug:'test-product',description:'A sufficient product description',price:40000,comparePrice:40000,badge:'sale',categoryId:'category',material:'Canvas',dimensions:'40 cm',image:'/images/test.jpg',color:'Black',hex:'#000000',size:'One size',stock:1};
 assert.equal(productSaveSchema.safeParse(p).success,false);
 assert.ok(productSaveSchema.safeParse({...p,comparePrice:50000}).success);
 const editor={...p,photos:[],variants:[{color:'Black',hex:'#000000',size:'One size',stock:1,imageUrl:null}]};
 assert.equal(catalogEditorSchema.safeParse(editor).success,false);
 assert.ok(catalogEditorSchema.safeParse({...editor,comparePrice:50000}).success);
});
