// CloudZio shop: starts a secure Stripe checkout for a digital product.
(function(){
  var URL='https://pyljmukjqnckkogmregm.supabase.co/functions/v1/digital-products',KEY='sb_publishable_qv3MZTjYzg23Y2H2-jbIuw_z6NbnxfB';
  window.czBuy=function(product,btn){
    var old=btn.textContent;btn.textContent='One moment...';btn.style.pointerEvents='none';
    fetch(URL,{method:'POST',headers:{'Content-Type':'application/json','apikey':KEY},body:JSON.stringify({action:'checkout',product:product})})
    .then(function(r){return r.json()}).then(function(d){if(d.url){location.href=d.url}else{throw 0}})
    .catch(function(){btn.textContent=old;btn.style.pointerEvents='';alert('Sorry, something went wrong. Please try again or email support@cloudzio.co.uk.')});
    return false;
  };
})();
