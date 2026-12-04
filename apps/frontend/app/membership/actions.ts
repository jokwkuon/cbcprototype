'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { crmContext } from '../../lib/crm-context';
import { parseMembership } from '../../lib/membership-validation';
import { formValues, recordId, ValidationError, type FormState } from '../../lib/crm-validation';
export async function saveMembership(editing:boolean,renewingFrom:string|null,_state:FormState,form:FormData):Promise<FormState>{
 let id:string;
 try{
  const {client,canWrite}=await crmContext();if(!canWrite)throw new Error('Your role cannot change memberships.');
  if (renewingFrom) {
   const { data: previous, error } = await client.from('memberships').select('contact_id,member_organization_id,start_date').eq('id',renewingFrom).maybeSingle();
   if (error || !previous) throw new Error('The previous term is unavailable.');
   form.set('contact_id', previous.contact_id ?? '');
   form.set('member_organization_id', previous.member_organization_id ?? '');
   if (String(form.get('start_date') ?? '') <= previous.start_date) {
    throw new ValidationError({start_date:'Choose a start date after the previous term started.'});
   }
  }
  const values=parseMembership(form);
  if(values.contact_id&&values.organization_id){
   const {data,error}=await client.from('contacts').select('id').eq('id',values.contact_id).eq('organization_id',values.organization_id).maybeSingle();
   if(renewingFrom && error?.code==='23505')throw new Error('This term has already been renewed. Reopen the previous term to view its successor.');if(error||!data)throw new ValidationError({organization_id:"Select the contact's organization or leave it blank to inherit affiliation."});
  }
  const query=editing?client.from('memberships').update(values).eq('id',recordId(form)):client.from('memberships').insert(renewingFrom ? {...values, renewed_from_id: renewingFrom} : values);
  const {data,error}=await query.select('id').single();if(renewingFrom && error?.code==='23505')throw new Error('This term has already been renewed. Reopen the previous term to view its successor.');if(error||!data)throw new Error('Unable to save membership. Check values, relationships and permissions.');id=data.id;
 }catch(error){return {values:formValues(form),errors:error instanceof ValidationError?error.errors:undefined,message:error instanceof Error?error.message:'Unable to save membership.'};}
 revalidatePath('/membership','layout');revalidatePath('/dashboard');redirect(`/membership/${id}`);
}
