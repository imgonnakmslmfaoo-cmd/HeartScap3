import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, SafeAreaView, StatusBar, Modal, Alert, ActivityIndicator } from 'react-native';
import { supabase } from './supabase';

const C = { bg:'#FFF5F8', pink:'#E99AB7', dark:'#A94F75', light:'#FCE4ED', white:'#FFFFFF', text:'#654452', muted:'#B58A9B' };

export default function App() {
  const [session,setSession]=useState(null), [profile,setProfile]=useState(null);
  const [email,setEmail]=useState(''), [username,setUsername]=useState(''), [password,setPassword]=useState('');
  const [isSignup,setIsSignup]=useState(false), [busy,setBusy]=useState(false), [loading,setLoading]=useState(true);
  const [tab,setTab]=useState('Início'), [message,setMessage]=useState(''), [newGroupName,setNewGroupName]=useState(''), [modalVisible,setModalVisible]=useState(false);
  const [groups,setGroups]=useState([]), [activeGroup,setActiveGroup]=useState(null), [messages,setMessages]=useState([]);\n  const [characters,setCharacters]=useState([]), [characterModal,setCharacterModal]=useState(false), [editingCharacter,setEditingCharacter]=useState(null);\n  const [charName,setCharName]=useState(''), [charDescription,setCharDescription]=useState(''), [charPersonality,setCharPersonality]=useState('');\n  const [inviteModal,setInviteModal]=useState(false), [inviteUsername,setInviteUsername]=useState('');
  const displayName=profile?.display_name || profile?.username || username || 'amiga';

  useEffect(()=>{
    let alive=true;
    supabase.auth.getSession().then(({data})=>{ if(alive){setSession(data.session);setLoading(false);} });
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{setSession(next);});
    return ()=>{alive=false;subscription.unsubscribe();};
  },[]);

  useEffect(()=>{ if(session?.user){loadProfile();loadGroups();loadCharacters();} else {setProfile(null);setGroups([]);setActiveGroup(null);setCharacters([]);} },[session?.user?.id]);

  async function loadProfile(){
    const {data,error}=await supabase.from('profiles').select('username,display_name').eq('id',session.user.id).maybeSingle();
    if(error) Alert.alert('Perfil',error.message);
    else setProfile(data);
  }

  async function loadCharacters(){\n    const {data,error}=await supabase.from('characters').select('id,owner_id,name,description,personality,avatar_url,is_official,created_at').order('is_official',{ascending:false}).order('name');\n    if(error){Alert.alert('Personagens',error.message);return;}\n    setCharacters(data||[]);\n  }\n\n  async function loadGroups(){
    const {data:members,error}=await supabase.from('group_members').select('group_id').eq('user_id',session.user.id);
    if(error){Alert.alert('Grupos',error.message);return;}
    const ids=(members||[]).map(x=>x.group_id);
    if(!ids.length){setGroups([]);return;}
    const {data:rows,error:groupError}=await supabase.from('groups').select('id,name,description').in('id',ids).order('created_at',{ascending:false});
    if(groupError){Alert.alert('Grupos',groupError.message);return;}
    const enriched=await Promise.all((rows||[]).map(async g=>{
      const {data:conv}=await supabase.from('conversations').select('id').eq('group_id',g.id).limit(1).maybeSingle();
      return {...g,conversationId:conv?.id||null};
    }));
    setGroups(enriched);
  }

  useEffect(()=>{
    if(!activeGroup?.conversationId) return;
    const channel=supabase.channel('messages-'+activeGroup.conversationId)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'conversation_id=eq.'+activeGroup.conversationId},payload=>{
        setMessages(prev=>prev.some(item=>item.id===payload.new.id)?prev:[...prev,payload.new]);
      })
      .subscribe();
    return ()=>{supabase.removeChannel(channel);};
  },[activeGroup?.conversationId]);

  async function openGroup(group){
    if(!group.conversationId){Alert.alert('Conversa','Este grupo ainda não tem uma conversa.');return;}
    setActiveGroup(group);
    const {data,error}=await supabase.from('messages').select('id,body,sender_id,created_at').eq('conversation_id',group.conversationId).order('created_at',{ascending:true});
    if(error) Alert.alert('Mensagens',error.message);
    else setMessages(data||[]);
  }

  async function authenticate(){
    if(!email.trim()||!password.trim()||(isSignup&&!username.trim())){Alert.alert('Ops!','Preencha todos os campos.');return;}
    setBusy(true);
    try{
      if(isSignup){
        const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{username:username.trim(),display_name:username.trim()}}});
        if(error) throw error;
        if(!data.session) Alert.alert('Quase lá!','Confira seu e-mail para confirmar a conta e depois entre no Heartscape. ♡');
        else Alert.alert('Bem-vinda!','Sua conta foi criada. ♡');
      }else{
        const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
      }
    }catch(e){Alert.alert('Não foi possível entrar',e.message||'Tente novamente.');}
    finally{setBusy(false);}
  }

  async function createGroup(){
    if(!newGroupName.trim()){Alert.alert('Ops!','Escolha um nome para o grupo.');return;}
    setBusy(true);
    try{
      const {data:group,error}=await supabase.from('groups').insert({name:newGroupName.trim(),description:'Um novo cantinho ♡',created_by:session.user.id}).select('id,name,description').single();
      if(error) throw error;
      const {data:conversation,error:convError}=await supabase.from('conversations').insert({group_id:group.id,title:group.name,created_by:session.user.id}).select('id').single();
      if(convError) throw convError;
      const {error:memberError}=await supabase.from('conversation_members').insert({conversation_id:conversation.id,user_id:session.user.id});
      if(memberError) throw memberError;
      const created={...group,conversationId:conversation.id};
      setGroups(prev=>[created,...prev]);setNewGroupName('');setModalVisible(false);openGroup(created);
    }catch(e){Alert.alert('Erro ao criar grupo',e.message||'Tente novamente.');}
    finally{setBusy(false);}
  }

  async function sendMessage(){
    const body=message.trim();
    if(!body||!activeGroup||!session?.user)return;
    const {data,error}=await supabase.from('messages').insert({conversation_id:activeGroup.conversationId,sender_id:session.user.id,body}).select('id,body,sender_id,created_at').single();
    if(error){Alert.alert('Mensagem não enviada',error.message);return;}
    setMessages(prev=>prev.some(item=>item.id===data.id)?prev:[...prev,data]);setMessage('');
  }

  function startCharacter(character=null){\n    setEditingCharacter(character);setCharName(character?.name||'');setCharDescription(character?.description||'');setCharPersonality(character?.personality||'');setCharacterModal(true);\n  }\n\n  async function saveCharacter(){\n    if(!charName.trim()){Alert.alert('Personagem','Dê um nome ao personagem.');return;}\n    setBusy(true);\n    const values={name:charName.trim(),description:charDescription.trim(),personality:charPersonality.trim(),owner_id:session.user.id,is_official:false};\n    const result=editingCharacter\n      ? await supabase.from('characters').update({name:values.name,description:values.description,personality:values.personality}).eq('id',editingCharacter.id).eq('owner_id',session.user.id).select().single()\n      : await supabase.from('characters').insert(values).select().single();\n    if(result.error) Alert.alert('Não foi possível salvar',result.error.message);\n    else {setCharacters(prev=>editingCharacter?prev.map(c=>c.id===result.data.id?result.data:c):[...prev,result.data].sort((a,b)=>a.name.localeCompare(b.name)));setCharacterModal(false);}\n    setBusy(false);\n  }\n\n  async function deleteCharacter(character){\n    Alert.alert('Excluir personagem?',`“${character.name}” será removido do seu elenco.`,[{text:'Cancelar',style:'cancel'},{text:'Excluir',style:'destructive',onPress:async()=>{const {error}=await supabase.from('characters').delete().eq('id',character.id).eq('owner_id',session.user.id);if(error)Alert.alert('Erro',error.message);else setCharacters(prev=>prev.filter(c=>c.id!==character.id));}}]);\n  }\n\n  async function inviteMember(){\n    const handle=inviteUsername.trim().replace(/^@/,'');\n    if(!handle){Alert.alert('Convite','Digite o nome de usuário.');return;}\n    setBusy(true);\n    try{\n      const {data:user,error}=await supabase.from('profiles').select('id,username,display_name').ilike('username',handle).maybeSingle();\n      if(error) throw error;\n      if(!user){Alert.alert('Não encontrado','Não achei esse nome de usuário. Confira a escrita.');return;}\n      if(user.id===session.user.id){Alert.alert('Ops','Você já está neste grupo!');return;}\n      const {error:addError}=await supabase.from('group_members').insert({group_id:activeGroup.id,user_id:user.id,role:'member'});\n      if(addError&& !/duplicate|already exists/i.test(addError.message)) throw addError;\n      const {error:convError}=await supabase.from('conversation_members').insert({conversation_id:activeGroup.conversationId,user_id:user.id});\n      if(convError&& !/duplicate|already exists/i.test(convError.message)) throw convError;\n      Alert.alert('Convite enviado ♡',`${user.display_name||user.username} agora faz parte do grupo.`);setInviteModal(false);setInviteUsername('');\n    }catch(e){Alert.alert('Não foi possível convidar',e.message||'Verifique se você tem permissão para adicionar membros.');}\n    finally{setBusy(false);}\n  }\n\n  async function logout(){
    const {error}=await supabase.auth.signOut();
    if(error) Alert.alert('Erro ao sair',error.message);
    setTab('Início');
  }


  const styles=StyleSheet.create({
    container:{flex:1,backgroundColor:C.bg},loginBox:{flex:1,justifyContent:'center',alignItems:'center',padding:28},logo:{fontSize:34,fontWeight:'bold',color:C.dark,marginBottom:10},subtitle:{color:C.muted,fontSize:14,marginBottom:25,textAlign:'center'},input:{width:'100%',backgroundColor:C.white,padding:16,borderRadius:15,marginBottom:14,borderWidth:1,borderColor:C.light,color:C.text},mainButton:{backgroundColor:C.pink,padding:16,borderRadius:15,width:'100%',alignItems:'center',marginTop:8},mainButtonText:{color:C.white,fontSize:17,fontWeight:'bold'},footer:{color:C.muted,marginTop:25},link:{color:C.dark,fontWeight:'bold',marginTop:18},topBar:{paddingHorizontal:22,paddingVertical:15,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomWidth:1,borderBottomColor:C.light},topLogo:{fontSize:22,fontWeight:'bold',color:C.dark},topFlower:{fontSize:23},content:{flex:1,padding:20},greeting:{fontSize:27,fontWeight:'bold',color:C.dark,marginTop:12},banner:{backgroundColor:C.light,padding:22,borderRadius:20,marginVertical:17},bannerTitle:{fontSize:20,color:C.dark,fontWeight:'bold',marginBottom:8},bannerText:{color:C.text,lineHeight:21},sectionHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:15,marginBottom:12},sectionTitle:{fontSize:20,fontWeight:'bold',color:C.dark},addText:{color:C.dark,fontWeight:'bold'},groupCard:{backgroundColor:C.white,borderRadius:17,padding:16,marginBottom:12,flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:C.light},groupEmoji:{fontSize:25,marginRight:14,color:C.pink},cardTitle:{color:C.dark,fontWeight:'bold',fontSize:16},cardDescription:{color:C.muted,fontSize:13,marginTop:5},arrow:{fontSize:25,color:C.pink},pageTitle:{fontSize:27,color:C.dark,fontWeight:'bold',marginTop:12,marginBottom:8},createButton:{backgroundColor:C.pink,padding:15,borderRadius:15,alignItems:'center',marginBottom:18},createButtonText:{color:C.white,fontWeight:'bold'},characterCard:{backgroundColor:C.white,padding:18,borderRadius:17,marginBottom:12,flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:C.light},characterEmoji:{fontSize:34,marginRight:15},profileCard:{backgroundColor:C.white,borderRadius:20,padding:30,alignItems:'center',marginTop:20},avatar:{fontSize:65,marginBottom:10},profileName:{color:C.dark,fontSize:22,fontWeight:'bold'},logoutButton:{backgroundColor:C.light,padding:16,borderRadius:15,alignItems:'center',marginTop:20},logoutText:{color:C.dark,fontWeight:'bold'},tabBar:{flexDirection:'row',backgroundColor:C.white,borderTopWidth:1,borderTopColor:C.light,paddingVertical:10,paddingBottom:14},tab:{flex:1,alignItems:'center'},tabIcon:{fontSize:23,color:C.muted},tabLabel:{fontSize:11,color:C.muted,marginTop:3},activeTab:{color:C.dark,fontWeight:'bold'},chatContainer:{flex:1},chatHeader:{padding:17,backgroundColor:C.white,borderBottomWidth:1,borderBottomColor:C.light},backText:{color:C.dark,fontSize:16,marginBottom:8},chatTitle:{color:C.dark,fontSize:20,fontWeight:'bold'},messages:{flex:1,padding:15},messageBubble:{backgroundColor:C.white,padding:13,borderRadius:15,alignSelf:'flex-start',maxWidth:'85%',marginBottom:12},myMessage:{backgroundColor:C.light,alignSelf:'flex-end'},messageSender:{color:C.dark,fontWeight:'bold',fontSize:12,marginBottom:5},messageText:{color:C.text,fontSize:15},emptyText:{textAlign:'center',color:C.muted,marginTop:30},messageInputRow:{flexDirection:'row',padding:12,backgroundColor:C.white,alignItems:'center'},messageInput:{flex:1,backgroundColor:C.bg,borderRadius:20,paddingHorizontal:16,paddingVertical:12,color:C.text},sendButton:{backgroundColor:C.pink,width:45,height:45,borderRadius:25,alignItems:'center',justifyContent:'center',marginLeft:9},sendText:{color:C.white,fontSize:20},modalBackground:{flex:1,backgroundColor:'rgba(50,20,35,0.35)',justifyContent:'center',padding:25},modalCard:{backgroundColor:C.bg,padding:23,borderRadius:22,alignItems:'center'},modalTitle:{fontSize:21,color:C.dark,fontWeight:'bold',marginBottom:20},cancelText:{color:C.muted,marginTop:18}
  });

  const card=(g,emoji='♡')=><TouchableOpacity key={g.id} style={styles.groupCard} onPress={()=>openGroup(g)}><Text style={styles.groupEmoji}>{emoji}</Text><View style={{flex:1}}><Text style={styles.cardTitle}>{g.name}</Text><Text style={styles.cardDescription}>{g.description||'Um lugar para conversar'}</Text></View><Text style={styles.arrow}>›</Text></TouchableOpacity>;

  function page(){
    if(tab==='Início')return <ScrollView showsVerticalScrollIndicator={false}><Text style={styles.greeting}>oi, {displayName}! ♡</Text><Text style={styles.subtitle}>que bom ter você por aqui.</Text><View style={styles.banner}><Text style={styles.bannerTitle}>welcome home ♡</Text><Text style={styles.bannerText}>Seu universo, suas pessoas, suas histórias.</Text></View><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Seus grupos</Text><TouchableOpacity onPress={()=>setModalVisible(true)}><Text style={styles.addText}>+ criar</Text></TouchableOpacity></View>{groups.map(g=>card(g))}{!groups.length&&<Text style={styles.emptyText}>Você ainda não tem grupos. Crie o primeiro! ♡</Text>}<View style={styles.banner}><Text style={styles.bannerTitle}>um mundo só seu 🌷</Text><Text style={styles.bannerText}>Crie grupos, conheça personagens e compartilhe momentos.</Text></View></ScrollView>;
    if(tab==='Conversas')return <ScrollView><Text style={styles.pageTitle}>Conversas ♡</Text><Text style={styles.subtitle}>Seus cantinhos de conversa.</Text><TouchableOpacity style={styles.createButton} onPress={()=>setModalVisible(true)}><Text style={styles.createButtonText}>＋ Novo grupo</Text></TouchableOpacity>{groups.map(g=>card(g,'💌'))}</ScrollView>;
    if(tab==='Explorar')return <ScrollView><Text style={styles.pageTitle}>Explorar ✨</Text><Text style={styles.subtitle}>Personagens oficiais e criados pela comunidade.</Text><TouchableOpacity style={styles.createButton} onPress={()=>startCharacter()}><Text style={styles.createButtonText}>＋ Criar personagem</Text></TouchableOpacity>{characters.map(c=><View key={c.id} style={styles.characterCard}><Text style={styles.characterEmoji}>{c.is_official?'⭐':'🌷'}</Text><View style={{flex:1}}><Text style={styles.cardTitle}>{c.name} {c.is_official?'· oficial':''}</Text><Text style={styles.cardDescription}>{c.description||'Sem descrição'}</Text>{!!c.personality&&<Text style={styles.cardDescription}>Personalidade: {c.personality}</Text>}{c.owner_id===session.user.id&&<View style={{flexDirection:'row',gap:18,marginTop:9}}><Text onPress={()=>startCharacter(c)} style={styles.addText}>Editar</Text><Text onPress={()=>deleteCharacter(c)} style={{color:C.dark}}>Excluir</Text></View>}</View></View>)}{!characters.length&&<Text style={styles.emptyText}>Ainda não há personagens. Crie o primeiro! ♡</Text>}</ScrollView>;
    return <View><Text style={styles.pageTitle}>Meu perfil ♡</Text><View style={styles.profileCard}><Text style={styles.avatar}>🌸</Text><Text style={styles.profileName}>{displayName}</Text><Text style={styles.cardDescription}>{session.user.email}</Text><Text style={styles.cardDescription}>membro do Heartscape ♡</Text></View><TouchableOpacity style={styles.logoutButton} onPress={logout}><Text style={styles.logoutText}>Sair da conta</Text></TouchableOpacity></View>;
  }

  if(loading)return <SafeAreaView style={styles.container}><ActivityIndicator color={C.dark} style={{flex:1}}/></SafeAreaView>;
  if(!session)return <SafeAreaView style={styles.container}><View style={styles.loginBox}><Text style={styles.logo}>♡ heartscape ♡</Text><Text style={styles.subtitle}>{isSignup?'crie sua conta e comece seu universo':'seu pequeno universo particular...'}</Text>{isSignup&&<TextInput style={styles.input} placeholder="Nome de usuário" placeholderTextColor={C.muted} value={username} onChangeText={setUsername} autoCapitalize="none" maxLength={30}/>}<TextInput style={styles.input} placeholder="Seu e-mail" placeholderTextColor={C.muted} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"/><TextInput style={styles.input} placeholder="Sua senha (mínimo 6 caracteres)" placeholderTextColor={C.muted} value={password} onChangeText={setPassword} secureTextEntry/><TouchableOpacity style={styles.mainButton} disabled={busy} onPress={authenticate}><Text style={styles.mainButtonText}>{busy?'aguarde...':isSignup?'criar conta ♡':'entrar ♡'}</Text></TouchableOpacity><TouchableOpacity onPress={()=>setIsSignup(!isSignup)}><Text style={styles.link}>{isSignup?'já tenho uma conta — entrar':'não tenho conta — criar uma'}</Text></TouchableOpacity><Text style={styles.footer}>made with love ♡</Text></View></SafeAreaView>;

  return <SafeAreaView style={styles.container}><StatusBar barStyle="dark-content" backgroundColor={C.bg}/>{activeGroup?<View style={styles.chatContainer}><View style={styles.chatHeader}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><TouchableOpacity onPress={()=>setActiveGroup(null)}><Text style={styles.backText}>‹ voltar</Text></TouchableOpacity><TouchableOpacity onPress={()=>setInviteModal(true)}><Text style={styles.addText}>＋ convidar</Text></TouchableOpacity></View><Text style={styles.chatTitle}>{activeGroup.name}</Text></View><ScrollView style={styles.messages} contentContainerStyle={{paddingBottom:15}}>{messages.map(m=><View key={m.id} style={[styles.messageBubble,m.sender_id===session.user.id&&styles.myMessage]}><Text style={styles.messageSender}>{m.sender_id===session.user.id?displayName:'Membro'}</Text><Text style={styles.messageText}>{m.body}</Text></View>)}{!messages.length&&<Text style={styles.emptyText}>Este cantinho ainda está vazio... mande um oi! ♡</Text>}</ScrollView><View style={styles.messageInputRow}><TextInput style={styles.messageInput} placeholder="Escreva uma mensagem..." placeholderTextColor={C.muted} value={message} onChangeText={setMessage}/><TouchableOpacity style={styles.sendButton} onPress={sendMessage}><Text style={styles.sendText}>➤</Text></TouchableOpacity></View></View>:<><View style={styles.topBar}><Text style={styles.topLogo}>♡ heartscape</Text><Text style={styles.topFlower}>🌷</Text></View><View style={styles.content}>{page()}</View><View style={styles.tabBar}>{[{name:'Início',icon:'⌂'},{name:'Conversas',icon:'♡'},{name:'Explorar',icon:'✧'},{name:'Perfil',icon:'☻'}].map(i=><TouchableOpacity key={i.name} style={styles.tab} onPress={()=>setTab(i.name)}><Text style={[styles.tabIcon,tab===i.name&&styles.activeTab]}>{i.icon}</Text><Text style={[styles.tabLabel,tab===i.name&&styles.activeTab]}>{i.name}</Text></TouchableOpacity>)}</View></>}
  <Modal visible={characterModal} transparent animationType="fade" onRequestClose={()=>setCharacterModal(false)}><View style={styles.modalBackground}><View style={styles.modalCard}><Text style={styles.modalTitle}>{editingCharacter?'Editar personagem':'Criar personagem'} ♡</Text><TextInput style={styles.input} placeholder="Nome" placeholderTextColor={C.muted} value={charName} onChangeText={setCharName} maxLength={50}/><TextInput style={styles.input} placeholder="Descrição" placeholderTextColor={C.muted} value={charDescription} onChangeText={setCharDescription} multiline maxLength={300}/><TextInput style={styles.input} placeholder="Personalidade (como ele age e fala)" placeholderTextColor={C.muted} value={charPersonality} onChangeText={setCharPersonality} multiline maxLength={1000}/><TouchableOpacity style={styles.mainButton} disabled={busy} onPress={saveCharacter}><Text style={styles.mainButtonText}>{busy?'salvando...':'Salvar personagem ♡'}</Text></TouchableOpacity><TouchableOpacity onPress={()=>setCharacterModal(false)}><Text style={styles.cancelText}>Cancelar</Text></TouchableOpacity></View></View></Modal>\n  <Modal visible={inviteModal} transparent animationType="fade" onRequestClose={()=>setInviteModal(false)}><View style={styles.modalBackground}><View style={styles.modalCard}><Text style={styles.modalTitle}>Convidar alguém ♡</Text><Text style={styles.cardDescription}>Digite o nome de usuário da pessoa.</Text><TextInput style={styles.input} placeholder="@usuario" placeholderTextColor={C.muted} value={inviteUsername} onChangeText={setInviteUsername} autoCapitalize="none"/><TouchableOpacity style={styles.mainButton} disabled={busy} onPress={inviteMember}><Text style={styles.mainButtonText}>{busy?'enviando...':'Adicionar ao grupo'}</Text></TouchableOpacity><TouchableOpacity onPress={()=>setInviteModal(false)}><Text style={styles.cancelText}>Cancelar</Text></TouchableOpacity></View></View></Modal>\n  <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={()=>setModalVisible(false)}><View style={styles.modalBackground}><View style={styles.modalCard}><Text style={styles.modalTitle}>Criar um grupo ♡</Text><TextInput style={styles.input} placeholder="Nome do grupo" placeholderTextColor={C.muted} value={newGroupName} onChangeText={setNewGroupName}/><TouchableOpacity style={styles.mainButton} disabled={busy} onPress={createGroup}><Text style={styles.mainButtonText}>{busy?'criando...':'Criar grupo'}</Text></TouchableOpacity><TouchableOpacity onPress={()=>setModalVisible(false)}><Text style={styles.cancelText}>Cancelar</Text></TouchableOpacity></View></View></Modal>
  </SafeAreaView>;
}
