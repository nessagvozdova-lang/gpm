import test from 'node:test';
import assert from 'node:assert/strict';
import {accountPageMediaSchema, defaultAccountPageMedia} from '../src/lib/account-page-media';

test('account pages have no generated photo by default and allow removing a photo',()=>{
 assert.deepEqual(defaultAccountPageMedia(),{image:'',alt:''});
 assert.deepEqual(accountPageMediaSchema.parse({image:''}),{image:'',alt:''});
});
test('account photo uses validated store image locations and bounded alternative text',()=>{
 for(const image of ['/images/example.jpg','https://res.cloudinary.com/store/image/upload/photo.jpg']) assert(accountPageMediaSchema.safeParse({image,alt:'Store photo'}).success);
 for(const image of ['javascript:alert(1)','http://evil.test/photo.jpg','/secret/photo.jpg','https://evil.test/photo.jpg']) assert(!accountPageMediaSchema.safeParse({image}).success);
 assert(!accountPageMediaSchema.safeParse({image:'',alt:'x'.repeat(181)}).success);
});
